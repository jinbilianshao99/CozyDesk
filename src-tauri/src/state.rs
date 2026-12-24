use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::error::DesktopError;
use crate::tray::TrayMenuHandles;
use crate::win_desktop;

/// Event emitted to the frontend whenever desktop interaction modes change.
pub const EVENT_DESKTOP_STATE_CHANGED: &str = "desktop-state-changed";

/// Event emitted when a foreground fullscreen application enters or exits.
pub const EVENT_FULLSCREEN_STATE_CHANGED: &str = "fullscreen-state-changed";

/// Event emitted when the user opens settings from the system tray.
pub const EVENT_OPEN_SETTINGS: &str = "open-settings-panel";

/// Event emitted to the dedicated `wallpaper` window when wallpaper settings change.
pub const EVENT_WALLPAPER_CHANGED: &str = "wallpaper-changed";

/// Label of the primary full-work-area desktop widget window.
pub const MAIN_WINDOW_LABEL: &str = "main";

/// Label of the dedicated background wallpaper window embedded under desktop icons.
pub const WALLPAPER_WINDOW_LABEL: &str = "wallpaper";

const FULLSCREEN_POLL_INTERVAL: Duration = Duration::from_millis(1500);
#[cfg(windows)]
const CURSOR_POLL_INTERVAL: Duration = Duration::from_millis(40);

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

/// Returns `true` when `(px, py)` falls within any interactive rectangle.
pub fn point_hits_any_rect(px: i32, py: i32, rects: &[InteractiveRect]) -> bool {
    rects.iter().any(|r| {
        r.width > 0
            && r.height > 0
            && px >= r.x
            && px < r.x + r.width
            && py >= r.y
            && py < r.y + r.height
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
}

impl Default for DesktopModeState {
    fn default() -> Self {
        Self {
            click_through: false,
            layout_locked: true,
            particles_enabled: true,
            wallpaper_behind_icons: false,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FullscreenStatePayload {
    pub is_fullscreen: bool,
}

/// Shared application state managed by Tauri.
pub struct AppState {
    modes: Mutex<DesktopModeState>,
    tray: Mutex<Option<TrayMenuHandles>>,
    wallpaper_state: Mutex<Option<Value>>,
    interactive_regions: Mutex<InteractiveHitConfig>,
    fullscreen_occluded: AtomicBool,
    native_click_through_active: AtomicBool,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            modes: Mutex::new(DesktopModeState::default()),
            tray: Mutex::new(None),
            wallpaper_state: Mutex::new(None),
            interactive_regions: Mutex::new(InteractiveHitConfig::default()),
            fullscreen_occluded: AtomicBool::new(false),
            native_click_through_active: AtomicBool::new(false),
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

    pub fn get_wallpaper_state(&self) -> Result<Option<Value>, DesktopError> {
        self.wallpaper_state
            .lock()
            .map(|guard| guard.clone())
            .map_err(|_| DesktopError::StateLock)
    }

    pub fn set_wallpaper_state(&self, wallpaper: Value) -> Result<(), DesktopError> {
        let mut guard = self
            .wallpaper_state
            .lock()
            .map_err(|_| DesktopError::StateLock)?;
        *guard = Some(wallpaper);
        Ok(())
    }

    pub fn is_wallpaper_transparent(&self) -> bool {
        self.wallpaper_state
            .lock()
            .map(|guard| is_wallpaper_mode_transparent(guard.as_ref()))
            .unwrap_or(false)
    }

    #[cfg_attr(not(windows), allow(dead_code))]
    pub fn interactive_config(&self) -> Result<InteractiveHitConfig, DesktopError> {
        self.interactive_regions
            .lock()
            .map(|guard| guard.clone())
            .map_err(|_| DesktopError::StateLock)
    }

    pub fn set_interactive_config(&self, config: InteractiveHitConfig) -> Result<(), DesktopError> {
        let mut guard = self
            .interactive_regions
            .lock()
            .map_err(|_| DesktopError::StateLock)?;
        *guard = config;
        Ok(())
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

    fn update_modes<F>(&self, updater: F) -> Result<DesktopModeState, DesktopError>
    where
        F: FnOnce(&mut DesktopModeState),
    {
        let mut guard = self.modes.lock().map_err(|_| DesktopError::StateLock)?;
        updater(&mut guard);
        Ok(*guard)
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
        let hit_config = state.interactive_config().unwrap_or_default();
        let cursor_local = win_desktop::main_window_hwnd_raw(&window)
            .and_then(win_desktop::cursor_pos_relative_to_window);
        compute_desired_native_click_through(
            snapshot,
            state.is_wallpaper_transparent(),
            &hit_config,
            cursor_local,
        )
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

/// Stores the latest wallpaper settings, forwards them to the `wallpaper` window,
/// and toggles native `wallpaper` window visibility for `"transparent"` mode.
pub fn apply_wallpaper_state(app: &AppHandle, wallpaper: Value) -> Result<(), DesktopError> {
    let state = app.state::<AppState>();
    let is_transparent = is_wallpaper_mode_transparent(Some(&wallpaper));
    state.set_wallpaper_state(wallpaper.clone())?;

    if let Err(err) = app.emit_to(WALLPAPER_WINDOW_LABEL, EVENT_WALLPAPER_CHANGED, &wallpaper) {
        tracing::warn!(%err, "failed to emit wallpaper-changed to wallpaper window");
    }

    if let Ok(snapshot) = state.snapshot()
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
pub fn spawn_fullscreen_watcher(app: AppHandle) {
    let spawned = std::thread::Builder::new()
        .name("cozydesk-fullscreen-watch".to_owned())
        .spawn(move || {
            loop {
                std::thread::sleep(FULLSCREEN_POLL_INTERVAL);

                let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
                    break;
                };
                let self_hwnd = win_desktop::main_window_hwnd_raw(&window);
                let is_fullscreen = win_desktop::is_foreground_window_fullscreen(self_hwnd);

                let state = app.state::<AppState>();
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
    let spawned = std::thread::Builder::new()
        .name("cozydesk-cursor-hit".to_owned())
        .spawn(move || {
            loop {
                std::thread::sleep(CURSOR_POLL_INTERVAL);

                let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
                    break;
                };
                let state = app.state::<AppState>();
                let Ok(modes) = state.snapshot() else {
                    continue;
                };
                let Ok(hit_config) = state.interactive_config() else {
                    continue;
                };
                let cursor_local = win_desktop::main_window_hwnd_raw(&window)
                    .and_then(win_desktop::cursor_pos_relative_to_window);
                let desired = compute_desired_native_click_through(
                    modes,
                    state.is_wallpaper_transparent(),
                    &hit_config,
                    cursor_local,
                );

                if desired != state.is_native_click_through_active() {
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
    }

    #[test]
    fn mode_state_serializes_in_camel_case() {
        let state = DesktopModeState {
            click_through: true,
            layout_locked: false,
            particles_enabled: false,
            wallpaper_behind_icons: true,
        };
        let json = serde_json::to_string(&state).unwrap();
        assert!(json.contains("\"clickThrough\":true"));
        assert!(json.contains("\"layoutLocked\":false"));
        assert!(json.contains("\"particlesEnabled\":false"));
        assert!(json.contains("\"wallpaperBehindIcons\":true"));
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
}
