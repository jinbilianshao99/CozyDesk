use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::error::DesktopError;
use crate::tray::TrayMenuHandles;
use crate::updater::VerifiedUpdateInstaller;
use crate::win_desktop;

/// Event emitted to the frontend whenever desktop interaction modes change.
pub const EVENT_DESKTOP_STATE_CHANGED: &str = "desktop-state-changed";

/// Event emitted when a foreground fullscreen application enters or exits.
pub const EVENT_FULLSCREEN_STATE_CHANGED: &str = "fullscreen-state-changed";

/// Event emitted when the user opens settings from the system tray.
pub const EVENT_OPEN_SETTINGS: &str = "open-settings-panel";

/// Event emitted when the user opens the onboarding guide from the system tray.
pub const EVENT_OPEN_GUIDE: &str = "open-guide-panel";

/// Event emitted when the user clicks "Check for Updates" from the system tray.
pub const EVENT_OPEN_UPDATES: &str = "open-updates-panel";

/// Event emitted to the dedicated `wallpaper` window when wallpaper settings change.
pub const EVENT_WALLPAPER_CHANGED: &str = "wallpaper-changed";

/// Label of the primary full-work-area desktop widget window.
pub const MAIN_WINDOW_LABEL: &str = "main";

/// Label of the dedicated background wallpaper window embedded under desktop icons.
pub const WALLPAPER_WINDOW_LABEL: &str = "wallpaper";

const FULLSCREEN_POLL_INTERVAL: Duration = Duration::from_millis(1500);
#[cfg(windows)]
const CURSOR_ACTIVE_POLL: Duration = Duration::from_millis(40);
#[cfg(windows)]
const CURSOR_IDLE_POLL: Duration = Duration::from_millis(100);
#[cfg(windows)]
const CURSOR_IDLE_THRESHOLD: Duration = Duration::from_millis(1500);

/// Screen-space rectangle (in physical pixels relative to `main` window's top-left)
/// representing an interactive UI element that must intercept mouse clicks.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InteractiveRect {
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
}

/// Hit-test configuration reported by the `main` window frontend.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InteractiveHitConfig {
    pub full_interactive: bool,
    pub regions: Vec<InteractiveRect>,
}

impl Default for InteractiveHitConfig {
    fn default() -> Self {
        Self {
            // Stay fully interactive until the frontend mounts and reports card regions.
            full_interactive: true,
            regions: Vec::new(),
        }
    }
}

/// Returns `true` when the persisted/synced wallpaper JSON explicitly selects `"transparent"`.
pub fn is_wallpaper_mode_transparent(wallpaper: Option<&Value>) -> bool {
    wallpaper
        .and_then(|v| v.get("mode"))
        .and_then(Value::as_str)
        == Some("transparent")
}

/// Returns `true` when the persisted/synced wallpaper JSON selects an active video wallpaper.
pub fn is_wallpaper_mode_video(wallpaper: Option<&Value>) -> bool {
    let Some(wp) = wallpaper else {
        return false;
    };
    match wp.get("mode").and_then(Value::as_str) {
        Some("builtin") => wp.get("builtinType").and_then(Value::as_str) == Some("video"),
        Some("custom") => wp.get("customKind").and_then(Value::as_str) == Some("video"),
        _ => false,
    }
}

/// Returns `true` when `pauseOnFullscreen` is enabled (defaults to `true` when omitted).
pub fn is_pause_on_fullscreen_enabled(wallpaper: Option<&Value>) -> bool {
    wallpaper
        .and_then(|v| v.get("pauseOnFullscreen"))
        .and_then(Value::as_bool)
        .unwrap_or(true)
}

/// Returns `true` when `(px, py)` falls within any interactive rectangle.
pub fn point_hits_any_rect(px: i32, py: i32, rects: &[InteractiveRect]) -> bool {
    rects.iter().any(|r| {
        r.width > 0
            && r.height > 0
            && px >= r.x
            && i64::from(px) < i64::from(r.x) + i64::from(r.width)
            && py >= r.y
            && i64::from(py) < i64::from(r.y) + i64::from(r.height)
    })
}

/// Computes whether the `main` window should currently have `WS_EX_TRANSPARENT` active.
pub fn compute_desired_native_click_through(
    modes: DesktopModeState,
    wallpaper_is_transparent: bool,
    hit_config: &InteractiveHitConfig,
    cursor_local: Option<(i32, i32)>,
) -> bool {
    if modes.click_through {
        return true;
    }
    if !modes.layout_locked || hit_config.full_interactive || hit_config.regions.is_empty() {
        return false;
    }
    if !modes.wallpaper_behind_icons && !wallpaper_is_transparent {
        return false;
    }
    cursor_local.is_some_and(|(lx, ly)| !point_hits_any_rect(lx, ly, &hit_config.regions))
}

/// Serializable snapshot of CozyDesk desktop interaction modes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopModeState {
    pub click_through: bool,
    pub layout_locked: bool,
    pub particles_enabled: bool,
    pub wallpaper_behind_icons: bool,
    #[serde(default)]
    pub widgets_hidden: bool,
}

impl Default for DesktopModeState {
    fn default() -> Self {
        Self {
            click_through: false,
            layout_locked: true,
            particles_enabled: true,
            wallpaper_behind_icons: false,
            widgets_hidden: false,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FullscreenStatePayload {
    pub is_fullscreen: bool,
}

/// RAII guard that releases the concurrent-download lock on drop.
pub struct UpdateDownloadGuard {
    flag: Arc<AtomicBool>,
}

impl Drop for UpdateDownloadGuard {
    fn drop(&mut self) {
        self.flag.store(false, Ordering::Release);
    }
}

/// Shared application state managed by Tauri.
pub struct AppState {
    modes: Mutex<DesktopModeState>,
    tray: Mutex<Option<TrayMenuHandles>>,
    wallpaper_state: Mutex<Option<Value>>,
    wallpaper_transparent: AtomicBool,
    wallpaper_is_video: AtomicBool,
    pause_on_fullscreen: AtomicBool,
    interactive_regions: Mutex<InteractiveHitConfig>,
    fullscreen_occluded: AtomicBool,
    fullscreen_wake: (Mutex<u64>, Condvar),
    native_click_through_active: AtomicBool,
    hit_state_version: AtomicU64,
    cursor_wake: (Mutex<u64>, Condvar),
    shutdown: AtomicBool,
    initial_store_cache: Mutex<Option<Value>>,
    store_io_lock: Arc<Mutex<()>>,
    update_downloading: Arc<AtomicBool>,
    update_cancel: Arc<AtomicBool>,
    verified_update_installer: Mutex<Option<VerifiedUpdateInstaller>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            modes: Mutex::new(DesktopModeState::default()),
            tray: Mutex::new(None),
            wallpaper_state: Mutex::new(None),
            wallpaper_transparent: AtomicBool::new(false),
            wallpaper_is_video: AtomicBool::new(false),
            pause_on_fullscreen: AtomicBool::new(true),
            interactive_regions: Mutex::new(InteractiveHitConfig::default()),
            fullscreen_occluded: AtomicBool::new(false),
            fullscreen_wake: (Mutex::new(0), Condvar::new()),
            native_click_through_active: AtomicBool::new(false),
            hit_state_version: AtomicU64::new(0),
            cursor_wake: (Mutex::new(0), Condvar::new()),
            shutdown: AtomicBool::new(false),
            initial_store_cache: Mutex::new(None),
            store_io_lock: Arc::new(Mutex::new(())),
            update_downloading: Arc::new(AtomicBool::new(false)),
            update_cancel: Arc::new(AtomicBool::new(false)),
            verified_update_installer: Mutex::new(None),
        }
    }
}

impl AppState {
    pub fn snapshot(&self) -> Result<DesktopModeState, DesktopError> {
        self.modes
            .lock()
            .map(|guard| *guard)
            .map_err(|_| DesktopError::StateLock)
    }

    pub fn is_fullscreen_occluded(&self) -> bool {
        self.fullscreen_occluded.load(Ordering::Relaxed)
    }

    pub fn set_fullscreen_occluded(&self, value: bool) -> bool {
        self.fullscreen_occluded.swap(value, Ordering::Relaxed) != value
    }

    pub fn is_native_click_through_active(&self) -> bool {
        self.native_click_through_active.load(Ordering::Relaxed)
    }

    pub fn set_native_click_through_active(&self, value: bool) {
        self.native_click_through_active
            .store(value, Ordering::Relaxed);
    }

    pub fn is_shutdown(&self) -> bool {
        self.shutdown.load(Ordering::Relaxed)
    }

    pub fn signal_shutdown(&self) {
        self.shutdown.store(true, Ordering::Relaxed);
        self.update_cancel.store(true, Ordering::Relaxed);
        self.notify_cursor_watcher();
        self.notify_fullscreen_watcher();
    }

    #[cfg_attr(not(windows), allow(dead_code))]
    pub fn hit_state_version(&self) -> u64 {
        self.hit_state_version.load(Ordering::Acquire)
    }

    pub fn notify_cursor_watcher(&self) {
        let (lock, cvar) = &self.cursor_wake;
        if let Ok(mut seq) = lock.lock() {
            *seq = seq.wrapping_add(1);
            self.hit_state_version.store(*seq, Ordering::Release);
            cvar.notify_all();
        } else {
            self.hit_state_version.fetch_add(1, Ordering::Release);
        }
    }

    pub fn notify_fullscreen_watcher(&self) {
        let (lock, cvar) = &self.fullscreen_wake;
        if let Ok(mut seq) = lock.lock() {
            *seq = seq.wrapping_add(1);
            cvar.notify_all();
        }
    }

    /// Returns `true` only when fullscreen polling is needed (auto-sleep enabled and
    /// at least one of ambient particles or video wallpaper is active).
    pub fn fullscreen_watch_needed(&self) -> bool {
        if !self.pause_on_fullscreen.load(Ordering::Relaxed) {
            return false;
        }
        if self.wallpaper_is_video.load(Ordering::Relaxed) {
            return true;
        }
        self.snapshot().map(|m| m.particles_enabled).unwrap_or(true)
    }

    pub fn get_wallpaper_state(&self) -> Result<Option<Value>, DesktopError> {
        self.wallpaper_state
            .lock()
            .map(|guard| guard.clone())
            .map_err(|_| DesktopError::StateLock)
    }

    /// Returns whether the native window needs to change visibility.
    pub fn set_wallpaper_state(&self, wallpaper: Value) -> Result<bool, DesktopError> {
        #[cfg(windows)]
        win_desktop::set_wallpaper_span(wallpaper["spanMonitors"].as_bool().unwrap_or(false));
        let is_transparent = is_wallpaper_mode_transparent(Some(&wallpaper));
        let is_video = is_wallpaper_mode_video(Some(&wallpaper));
        let pause_fs = is_pause_on_fullscreen_enabled(Some(&wallpaper));
        let (changed, fullscreen_flags_changed) = {
            let mut guard = self
                .wallpaper_state
                .lock()
                .map_err(|_| DesktopError::StateLock)?;
            *guard = Some(wallpaper);
            let transparent_changed = self
                .wallpaper_transparent
                .swap(is_transparent, Ordering::Relaxed)
                != is_transparent;
            let video_changed =
                self.wallpaper_is_video.swap(is_video, Ordering::Relaxed) != is_video;
            let pause_changed =
                self.pause_on_fullscreen.swap(pause_fs, Ordering::Relaxed) != pause_fs;
            (transparent_changed, video_changed || pause_changed)
        };
        if changed {
            self.notify_cursor_watcher();
        }
        if fullscreen_flags_changed {
            self.notify_fullscreen_watcher();
        }
        Ok(changed)
    }

    pub fn is_wallpaper_transparent(&self) -> bool {
        self.wallpaper_transparent.load(Ordering::Relaxed)
    }

    pub fn set_initial_store_cache(&self, value: Value) -> Result<(), DesktopError> {
        let mut guard = self
            .initial_store_cache
            .lock()
            .map_err(|_| DesktopError::StateLock)?;
        *guard = Some(value);
        Ok(())
    }

    pub fn take_initial_store_cache(&self) -> Result<Option<Value>, DesktopError> {
        let mut guard = self
            .initial_store_cache
            .lock()
            .map_err(|_| DesktopError::StateLock)?;
        Ok(guard.take())
    }

    pub fn clear_initial_store_cache(&self) -> Result<(), DesktopError> {
        let mut guard = self
            .initial_store_cache
            .lock()
            .map_err(|_| DesktopError::StateLock)?;
        *guard = None;
        Ok(())
    }

    pub fn store_io_lock(&self) -> Arc<Mutex<()>> {
        Arc::clone(&self.store_io_lock)
    }

    pub fn try_begin_update_download(&self) -> Result<UpdateDownloadGuard, DesktopError> {
        if self
            .update_downloading
            .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .is_err()
        {
            return Err(DesktopError::Update {
                operation: "concurrent_download",
                detail: "已有安装包正在下载中，请稍候".to_owned(),
            });
        }
        self.update_cancel.store(false, Ordering::Release);
        Ok(UpdateDownloadGuard {
            flag: Arc::clone(&self.update_downloading),
        })
    }

    pub fn cancel_update_download(&self) {
        self.update_cancel.store(true, Ordering::Release);
    }

    pub fn update_cancel_flag(&self) -> Arc<AtomicBool> {
        Arc::clone(&self.update_cancel)
    }

    pub fn set_verified_update_installer(
        &self,
        installer: VerifiedUpdateInstaller,
    ) -> Result<(), DesktopError> {
        let mut guard = self
            .verified_update_installer
            .lock()
            .map_err(|_| DesktopError::StateLock)?;
        *guard = Some(installer);
        Ok(())
    }

    pub fn get_verified_update_installer(
        &self,
    ) -> Result<Option<VerifiedUpdateInstaller>, DesktopError> {
        self.verified_update_installer
            .lock()
            .map(|guard| guard.clone())
            .map_err(|_| DesktopError::StateLock)
    }

    pub fn set_interactive_config(&self, config: InteractiveHitConfig) -> Result<(), DesktopError> {
        {
            let mut guard = self
                .interactive_regions
                .lock()
                .map_err(|_| DesktopError::StateLock)?;
            *guard = config;
        }
        self.notify_cursor_watcher();
        Ok(())
    }

    /// Returns `true` only when cursor polling is actually needed to toggle click-through.
    #[cfg_attr(not(windows), allow(dead_code))]
    pub fn dynamic_hit_test_needed(&self) -> Result<bool, DesktopError> {
        let modes = self.snapshot()?;
        if modes.click_through || !modes.layout_locked {
            return Ok(false);
        }
        if !modes.wallpaper_behind_icons && !self.is_wallpaper_transparent() {
            return Ok(false);
        }
        let guard = self
            .interactive_regions
            .lock()
            .map_err(|_| DesktopError::StateLock)?;
        Ok(!guard.full_interactive && !guard.regions.is_empty())
    }

    /// Evaluates whether `WS_EX_TRANSPARENT` should be active without cloning region rects.
    pub fn evaluate_desired_click_through(
        &self,
        cursor_local: Option<(i32, i32)>,
    ) -> Result<bool, DesktopError> {
        let modes = self.snapshot()?;
        let wallpaper_is_transparent = self.is_wallpaper_transparent();
        let guard = self
            .interactive_regions
            .lock()
            .map_err(|_| DesktopError::StateLock)?;
        Ok(compute_desired_native_click_through(
            modes,
            wallpaper_is_transparent,
            &guard,
            cursor_local,
        ))
    }

    pub fn set_wallpaper_behind_icons(
        &self,
        behind_icons: bool,
    ) -> Result<DesktopModeState, DesktopError> {
        self.update_modes(|modes| {
            modes.wallpaper_behind_icons = behind_icons;
        })
    }

    pub fn set_tray_handles(&self, handles: TrayMenuHandles) -> Result<(), DesktopError> {
        let mut guard = self.tray.lock().map_err(|_| DesktopError::StateLock)?;
        *guard = Some(handles);
        Ok(())
    }

    pub fn sync_tray_update_hint(&self, latest_version: Option<&str>) {
        if let Ok(guard) = self.tray.lock()
            && let Some(handles) = guard.as_ref()
            && let Err(err) = handles.set_update_hint(latest_version)
        {
            tracing::warn!(%err, "failed to update tray menu update hint");
        }
    }

    fn update_modes<F>(&self, updater: F) -> Result<DesktopModeState, DesktopError>
    where
        F: FnOnce(&mut DesktopModeState),
    {
        let snapshot = {
            let mut guard = self.modes.lock().map_err(|_| DesktopError::StateLock)?;
            updater(&mut guard);
            *guard
        };
        self.notify_cursor_watcher();
        self.notify_fullscreen_watcher();
        Ok(snapshot)
    }

    fn sync_tray(&self, state: DesktopModeState) -> Result<(), DesktopError> {
        let guard = self.tray.lock().map_err(|_| DesktopError::StateLock)?;
        if let Some(handles) = guard.as_ref() {
            handles.sync_labels(state)?;
        }
        Ok(())
    }
}

/// Applies click-through mode to the native window, updates shared state,
/// refreshes system tray labels, and notifies the frontend.
pub fn apply_click_through(
    app: &AppHandle,
    enabled: bool,
) -> Result<DesktopModeState, DesktopError> {
    let window = app
        .get_webview_window(MAIN_WINDOW_LABEL)
        .ok_or_else(|| DesktopError::WindowNotFound(MAIN_WINDOW_LABEL.to_owned()))?;

    let state = app.state::<AppState>();
    let snapshot = state.update_modes(|modes| {
        modes.click_through = enabled;
    })?;

    let desired_native = if enabled {
        true
    } else {
        let cursor_local = win_desktop::main_window_hwnd_raw(&window)
            .and_then(win_desktop::cursor_pos_relative_to_window);
        state.evaluate_desired_click_through(cursor_local)?
    };
    win_desktop::set_click_through(&window, desired_native)?;
    state.set_native_click_through_active(desired_native);

    if let Err(err) = state.sync_tray(snapshot) {
        tracing::warn!(%err, "failed to sync tray labels after click-through update");
    }

    app.emit(EVENT_DESKTOP_STATE_CHANGED, snapshot)?;
    tracing::info!(click_through = enabled, "click-through mode updated");
    Ok(snapshot)
}

/// Updates layout lock mode in shared state, refreshes tray labels, and notifies frontend.
pub fn apply_layout_locked(
    app: &AppHandle,
    locked: bool,
) -> Result<DesktopModeState, DesktopError> {
    let state = app.state::<AppState>();
    let snapshot = state.update_modes(|modes| {
        modes.layout_locked = locked;
    })?;

    // Immediately restore native clickability when entering layout edit mode.
    if !locked
        && !snapshot.click_through
        && let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL)
    {
        if let Err(err) = win_desktop::set_click_through(&window, false) {
            tracing::warn!(%err, "failed to clear click-through when entering edit mode");
        } else {
            state.set_native_click_through_active(false);
        }
    }

    if let Err(err) = state.sync_tray(snapshot) {
        tracing::warn!(%err, "failed to sync tray labels after layout-lock update");
    }

    app.emit(EVENT_DESKTOP_STATE_CHANGED, snapshot)?;
    tracing::info!(layout_locked = locked, "layout lock mode updated");
    Ok(snapshot)
}

/// Updates ambient particle animation toggle, refreshes tray labels, and notifies frontend.
pub fn apply_particles_enabled(
    app: &AppHandle,
    enabled: bool,
) -> Result<DesktopModeState, DesktopError> {
    let state = app.state::<AppState>();
    let snapshot = state.update_modes(|modes| {
        modes.particles_enabled = enabled;
    })?;

    if let Err(err) = state.sync_tray(snapshot) {
        tracing::warn!(%err, "failed to sync tray labels after particles update");
    }

    app.emit(EVENT_DESKTOP_STATE_CHANGED, snapshot)?;
    tracing::info!(particles_enabled = enabled, "particles mode updated");
    Ok(snapshot)
}

/// Temporarily hides or shows all journal widgets (screen-sharing / privacy mode).
pub fn apply_widgets_hidden(
    app: &AppHandle,
    hidden: bool,
) -> Result<DesktopModeState, DesktopError> {
    let state = app.state::<AppState>();
    let snapshot = state.update_modes(|modes| {
        modes.widgets_hidden = hidden;
    })?;

    if let Err(err) = state.sync_tray(snapshot) {
        tracing::warn!(%err, "failed to sync tray labels after widgets-hidden update");
    }

    app.emit(EVENT_DESKTOP_STATE_CHANGED, snapshot)?;
    tracing::info!(widgets_hidden = hidden, "widgets visibility toggled");
    Ok(snapshot)
}

/// Stores the latest wallpaper settings, forwards them to the `wallpaper` window,
/// and toggles native `wallpaper` window visibility for `"transparent"` mode.
pub fn apply_wallpaper_state(app: &AppHandle, wallpaper: Value) -> Result<(), DesktopError> {
    let state = app.state::<AppState>();
    let is_transparent = is_wallpaper_mode_transparent(Some(&wallpaper));
    let visibility_changed = state.set_wallpaper_state(wallpaper.clone())?;

    if let Err(err) = app.emit_to(WALLPAPER_WINDOW_LABEL, EVENT_WALLPAPER_CHANGED, &wallpaper) {
        tracing::warn!(%err, "failed to emit wallpaper-changed to wallpaper window");
    }

    if visibility_changed
        && let Ok(snapshot) = state.snapshot()
        && snapshot.wallpaper_behind_icons
        && let Some(wp_win) = app.get_webview_window(WALLPAPER_WINDOW_LABEL)
        && let Err(err) = win_desktop::set_wallpaper_visible(&wp_win, !is_transparent)
    {
        tracing::warn!(%err, "failed to update wallpaper window visibility");
    }

    Ok(())
}

/// Updates the interactive screen-space hit-test rectangles reported by `main`.
pub fn apply_interactive_regions(
    app: &AppHandle,
    full_interactive: bool,
    regions: Vec<InteractiveRect>,
) -> Result<(), DesktopError> {
    let state = app.state::<AppState>();
    state.set_interactive_config(InteractiveHitConfig {
        full_interactive,
        regions,
    })?;

    if full_interactive
        && let Ok(snapshot) = state.snapshot()
        && !snapshot.click_through
        && let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL)
        && state.is_native_click_through_active()
    {
        if let Err(err) = win_desktop::set_click_through(&window, false) {
            tracing::warn!(%err, "failed to clear click-through for full-interactive UI");
        } else {
            state.set_native_click_through_active(false);
        }
    }

    Ok(())
}

/// Re-attaches both desktop layers in strict order: `wallpaper` beneath desktop
/// icons FIRST (so `0x052C` finishes settling `SHELLDLL_DefView`), then `main`.
pub fn reapply_desktop_layers(app: &AppHandle) -> Result<DesktopModeState, DesktopError> {
    let state = app.state::<AppState>();
    let is_transparent = state.is_wallpaper_transparent();

    let behind_icons = if let Some(wp_win) = app.get_webview_window(WALLPAPER_WINDOW_LABEL) {
        match win_desktop::attach_wallpaper_layer(&wp_win, !is_transparent) {
            Ok(attached) => attached,
            Err(err) => {
                tracing::warn!(%err, "failed to attach wallpaper window during reapply");
                false
            }
        }
    } else {
        false
    };

    let main_win = app
        .get_webview_window(MAIN_WINDOW_LABEL)
        .ok_or_else(|| DesktopError::WindowNotFound(MAIN_WINDOW_LABEL.to_owned()))?;
    win_desktop::reapply_desktop_bottom(&main_win)?;

    let snapshot = state.set_wallpaper_behind_icons(behind_icons)?;
    if let Err(err) = state.sync_tray(snapshot) {
        tracing::warn!(%err, "failed to sync tray labels after reapply desktop layers");
    }
    app.emit(EVENT_DESKTOP_STATE_CHANGED, snapshot)?;
    Ok(snapshot)
}

/// Spawns a lightweight background watcher that detects fullscreen foreground
/// applications and notifies the frontend to pause ambient canvas/video rendering.
/// Sleeps on a `Condvar` with zero wakeups whenever neither particles nor video
/// wallpaper require fullscreen occlusion monitoring.
pub fn spawn_fullscreen_watcher(app: AppHandle) {
    let spawned = std::thread::Builder::new()
        .name("cozydesk-fullscreen-watch".to_owned())
        .spawn(move || {
            loop {
                let state = app.state::<AppState>();
                if state.is_shutdown() {
                    break;
                }

                let (lock, cvar) = &state.fullscreen_wake;
                let seq_before = lock.lock().map(|g| *g).unwrap_or(0);

                if !state.fullscreen_watch_needed() {
                    if state.set_fullscreen_occluded(false) {
                        let payload = FullscreenStatePayload {
                            is_fullscreen: false,
                        };
                        let _ = app.emit(EVENT_FULLSCREEN_STATE_CHANGED, payload);
                    }
                    if let Ok(mut guard) = lock.lock() {
                        while *guard == seq_before && !state.is_shutdown() {
                            match cvar.wait(guard) {
                                Ok(next) => guard = next,
                                Err(_) => return,
                            }
                        }
                    }
                    continue;
                }

                let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
                    break;
                };
                let self_hwnd = win_desktop::main_window_hwnd_raw(&window);
                let is_fullscreen = win_desktop::is_foreground_window_fullscreen(self_hwnd);

                if state.set_fullscreen_occluded(is_fullscreen) {
                    tracing::debug!(
                        is_fullscreen,
                        "foreground fullscreen occlusion state changed"
                    );
                    let payload = FullscreenStatePayload { is_fullscreen };
                    if let Err(err) = app.emit(EVENT_FULLSCREEN_STATE_CHANGED, payload) {
                        tracing::warn!(%err, "failed to emit fullscreen state event");
                    }
                }

                if let Ok(guard) = lock.lock()
                    && *guard == seq_before
                    && !state.is_shutdown()
                {
                    let _ = cvar.wait_timeout(guard, FULLSCREEN_POLL_INTERVAL);
                }
            }
        });

    if let Err(err) = spawned {
        tracing::warn!(%err, "failed to spawn fullscreen watcher thread");
    }
}

/// Spawns a lightweight Windows background thread that dynamically toggles
/// `WS_EX_TRANSPARENT` on `main` when the cursor moves between transparent
/// desktop space and interactive CozyDesk cards.
#[cfg(windows)]
pub fn spawn_cursor_passthrough_watcher(app: AppHandle) {
    use std::time::Instant;

    let spawned = std::thread::Builder::new()
        .name("cozydesk-cursor-hit".to_owned())
        .spawn(move || {
            let mut last_cursor: Option<(i32, i32)> = None;
            let mut last_move_at = Instant::now();
            let mut last_version = None;
            let state = app.state::<AppState>();

            loop {
                if state.is_shutdown() {
                    break;
                }

                let ver_before = state.hit_state_version();
                // Only active hit testing records a version. All mode, visibility
                // and region changes invalidate it via notify_cursor_watcher().
                let needed = match last_version {
                    Some(version) if version == ver_before => true,
                    _ => match state.dynamic_hit_test_needed() {
                        Ok(needed) => needed,
                        Err(_) => {
                            std::thread::sleep(CURSOR_IDLE_POLL);
                            continue;
                        }
                    },
                };

                if !needed {
                    if let Ok(desired) = state.evaluate_desired_click_through(None)
                        && desired != state.is_native_click_through_active()
                    {
                        state.set_native_click_through_active(desired);
                        let app_handle = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            let st = app_handle.state::<AppState>();
                            let latest = st.is_native_click_through_active();
                            if let Some(win) = app_handle.get_webview_window(MAIN_WINDOW_LABEL)
                                && let Err(err) = win_desktop::set_click_through(&win, latest)
                            {
                                tracing::warn!(%err, "failed to sync click-through state");
                            }
                        });
                    }
                    last_cursor = None;
                    last_version = None;

                    let (lock, cvar) = &state.cursor_wake;
                    if let Ok(mut seq) = lock.lock() {
                        while *seq == ver_before && !state.is_shutdown() {
                            match cvar.wait(seq) {
                                Ok(next) => seq = next,
                                Err(_) => return,
                            }
                        }
                    }
                    continue;
                }

                let cur = win_desktop::cursor_screen_pos();
                if cur != last_cursor || Some(ver_before) != last_version {
                    let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
                        break;
                    };
                    if cur != last_cursor {
                        last_move_at = Instant::now();
                    }
                    let cursor_local = cur.and_then(|(cx, cy)| {
                        let (left, top) = win_desktop::main_window_hwnd_raw(&window)
                            .and_then(win_desktop::window_top_left)?;
                        Some((cx.saturating_sub(left), cy.saturating_sub(top)))
                    });
                    if let Ok(desired) = state.evaluate_desired_click_through(cursor_local)
                        && desired != state.is_native_click_through_active()
                    {
                        state.set_native_click_through_active(desired);
                        let app_handle = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            let st = app_handle.state::<AppState>();
                            let latest = st.is_native_click_through_active();
                            if let Some(win) = app_handle.get_webview_window(MAIN_WINDOW_LABEL)
                                && let Err(err) = win_desktop::set_click_through(&win, latest)
                            {
                                tracing::warn!(%err, "failed to update dynamic click-through");
                            }
                        });
                    }
                    last_cursor = cur;
                    last_version = Some(ver_before);
                }

                let wait_dur = if last_move_at.elapsed() >= CURSOR_IDLE_THRESHOLD {
                    CURSOR_IDLE_POLL
                } else {
                    CURSOR_ACTIVE_POLL
                };

                let (lock, cvar) = &state.cursor_wake;
                if let Ok(guard) = lock.lock()
                    && *guard == ver_before
                    && !state.is_shutdown()
                {
                    let _ = cvar.wait_timeout(guard, wait_dur);
                }
            }
        });

    if let Err(err) = spawned {
        tracing::warn!(%err, "failed to spawn cursor passthrough watcher thread");
    }
}

#[cfg(not(windows))]
pub fn spawn_cursor_passthrough_watcher(_app: AppHandle) {}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn default_mode_state_is_interactive_locked_and_particles_on() {
        let state = DesktopModeState::default();
        assert!(!state.click_through);
        assert!(state.layout_locked);
        assert!(state.particles_enabled);
        assert!(!state.wallpaper_behind_icons);
        assert!(!state.widgets_hidden);
    }

    #[test]
    fn mode_state_serializes_in_camel_case() {
        let state = DesktopModeState {
            click_through: true,
            layout_locked: false,
            particles_enabled: false,
            wallpaper_behind_icons: true,
            widgets_hidden: true,
        };
        let json = serde_json::to_string(&state).unwrap();
        assert!(json.contains("\"clickThrough\":true"));
        assert!(json.contains("\"layoutLocked\":false"));
        assert!(json.contains("\"particlesEnabled\":false"));
        assert!(json.contains("\"wallpaperBehindIcons\":true"));
        assert!(json.contains("\"widgetsHidden\":true"));
    }

    #[test]
    fn detects_transparent_wallpaper_mode() {
        assert!(!is_wallpaper_mode_transparent(None));
        assert!(!is_wallpaper_mode_transparent(Some(
            &json!({ "mode": "preset" })
        )));
        assert!(!is_wallpaper_mode_transparent(Some(
            &json!({ "mode": "builtin" })
        )));
        assert!(is_wallpaper_mode_transparent(Some(
            &json!({ "mode": "transparent" })
        )));
    }

    #[test]
    fn smart_click_through_respects_modes_and_hit_regions() {
        let card = InteractiveRect {
            x: 800,
            y: 100,
            width: 400,
            height: 300,
        };
        let cfg = InteractiveHitConfig {
            full_interactive: false,
            regions: vec![card],
        };
        let dual_modes = DesktopModeState {
            click_through: false,
            layout_locked: true,
            particles_enabled: true,
            wallpaper_behind_icons: true,
            widgets_hidden: false,
        };

        // Cursor over empty left desktop area -> pass through to desktop icons.
        assert!(compute_desired_native_click_through(
            dual_modes,
            false,
            &cfg,
            Some((100, 200))
        ));
        // Cursor inside card rect -> keep interactive.
        assert!(!compute_desired_native_click_through(
            dual_modes,
            false,
            &cfg,
            Some((900, 200))
        ));
        // Manual click-through always forces true even inside card.
        assert!(compute_desired_native_click_through(
            DesktopModeState {
                click_through: true,
                ..dual_modes
            },
            false,
            &cfg,
            Some((900, 200))
        ));
        // Edit mode or full_interactive always stays clickable (unless manual click-through).
        assert!(!compute_desired_native_click_through(
            DesktopModeState {
                layout_locked: false,
                ..dual_modes
            },
            false,
            &cfg,
            Some((100, 200))
        ));
        assert!(!compute_desired_native_click_through(
            dual_modes,
            false,
            &InteractiveHitConfig {
                full_interactive: true,
                regions: vec![card],
            },
            Some((100, 200))
        ));
        // Fallback single-window non-transparent keeps full window clickable unless user forced click-through.
        assert!(!compute_desired_native_click_through(
            DesktopModeState {
                wallpaper_behind_icons: false,
                ..dual_modes
            },
            false,
            &cfg,
            Some((100, 200))
        ));
        // Fallback single-window in native transparent mode allows passthrough on empty area.
        assert!(compute_desired_native_click_through(
            DesktopModeState {
                wallpaper_behind_icons: false,
                ..dual_modes
            },
            true,
            &cfg,
            Some((100, 200))
        ));
    }

    #[test]
    fn wallpaper_transparent_atomic_syncs_and_drives_dynamic_hit_testing() {
        let state = AppState::default();
        let card = InteractiveRect {
            x: 500,
            y: 100,
            width: 300,
            height: 200,
        };
        assert!(!state.is_wallpaper_transparent());
        assert!(!state.dynamic_hit_test_needed().unwrap());

        state
            .set_interactive_config(InteractiveHitConfig {
                full_interactive: false,
                regions: vec![card],
            })
            .unwrap();
        // Single-window non-transparent -> polling not needed.
        assert!(!state.dynamic_hit_test_needed().unwrap());
        assert!(
            !state
                .evaluate_desired_click_through(Some((10, 10)))
                .unwrap()
        );

        let v0 = state.hit_state_version();
        state
            .set_wallpaper_state(json!({ "mode": "transparent" }))
            .unwrap();
        assert!(state.is_wallpaper_transparent());
        assert!(state.hit_state_version() > v0);
        assert!(state.dynamic_hit_test_needed().unwrap());
        assert!(
            state
                .evaluate_desired_click_through(Some((10, 10)))
                .unwrap()
        );
        assert!(
            !state
                .evaluate_desired_click_through(Some((600, 150)))
                .unwrap()
        );

        state
            .set_wallpaper_state(json!({ "mode": "preset" }))
            .unwrap();
        assert!(!state.is_wallpaper_transparent());
        assert!(!state.dynamic_hit_test_needed().unwrap());
    }

    #[test]
    fn wallpaper_slider_does_not_wake_cursor_or_toggle_visibility() {
        let state = AppState::default();
        let version = state.hit_state_version();
        for dim in 0..=45 {
            let wallpaper = json!({"mode": "preset", "dimOverlay": dim as f64 / 100.0});
            assert!(!state.set_wallpaper_state(wallpaper.clone()).unwrap());
            assert_eq!(state.get_wallpaper_state().unwrap(), Some(wallpaper));
        }
        assert_eq!(state.hit_state_version(), version);
        assert!(
            state
                .set_wallpaper_state(json!({"mode":"transparent"}))
                .unwrap()
        );
        assert!(
            !state
                .set_wallpaper_state(json!({"mode":"transparent"}))
                .unwrap()
        );
        assert!(
            state
                .set_wallpaper_state(json!({"mode":"builtin"}))
                .unwrap()
        );
        assert_eq!(state.hit_state_version(), version + 2);
    }

    #[test]
    fn hit_test_handles_extreme_rectangle_edges() {
        let rect = InteractiveRect {
            x: i32::MAX - 1,
            y: i32::MAX,
            width: 2,
            height: 1,
        };
        assert!(point_hits_any_rect(i32::MAX, i32::MAX, &[rect]));
        assert!(!point_hits_any_rect(i32::MIN, i32::MAX, &[rect]));
    }

    #[test]
    fn initial_store_cache_takes_once_and_clears() {
        let state = AppState::default();
        assert_eq!(state.take_initial_store_cache().unwrap(), None);

        let payload = json!({ "version": 1, "activeMemoId": "memo-1" });
        state.set_initial_store_cache(payload.clone()).unwrap();
        assert_eq!(state.take_initial_store_cache().unwrap(), Some(payload));
        assert_eq!(state.take_initial_store_cache().unwrap(), None);

        state
            .set_initial_store_cache(json!({ "version": 1 }))
            .unwrap();
        state.clear_initial_store_cache().unwrap();
        assert_eq!(state.take_initial_store_cache().unwrap(), None);
    }

    #[test]
    fn fullscreen_watch_only_runs_when_particles_or_video_need_it() {
        let state = AppState::default();
        // Default: particles enabled + pause_on_fullscreen true -> needed.
        assert!(state.fullscreen_watch_needed());

        // Turn off particles while wallpaper is static -> not needed (0 wakeups).
        state
            .update_modes(|m| {
                m.particles_enabled = false;
            })
            .unwrap();
        assert!(!state.fullscreen_watch_needed());

        // Switch to builtin video wallpaper -> needed even with particles off.
        state
            .set_wallpaper_state(json!({
                "mode": "builtin",
                "builtinType": "video",
                "pauseOnFullscreen": true
            }))
            .unwrap();
        assert!(state.fullscreen_watch_needed());

        // Disable pauseOnFullscreen -> not needed.
        state
            .set_wallpaper_state(json!({
                "mode": "builtin",
                "builtinType": "video",
                "pauseOnFullscreen": false
            }))
            .unwrap();
        assert!(!state.fullscreen_watch_needed());
    }

    #[test]
    fn update_download_guard_prevents_concurrent_runs_and_releases_on_drop() {
        let state = AppState::default();
        let guard = state.try_begin_update_download().unwrap();
        assert!(state.try_begin_update_download().is_err());
        drop(guard);
        assert!(state.try_begin_update_download().is_ok());
    }
}
