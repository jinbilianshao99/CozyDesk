use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::{Deserialize, Serialize};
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

/// Label of the primary full-work-area desktop window.
pub const MAIN_WINDOW_LABEL: &str = "main";

const FULLSCREEN_POLL_INTERVAL: Duration = Duration::from_millis(1500);

/// Serializable snapshot of CozyDesk desktop interaction modes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopModeState {
    pub click_through: bool,
    pub layout_locked: bool,
    pub particles_enabled: bool,
}

impl Default for DesktopModeState {
    fn default() -> Self {
        Self {
            click_through: false,
            layout_locked: true,
            particles_enabled: true,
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
    fullscreen_occluded: AtomicBool,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            modes: Mutex::new(DesktopModeState::default()),
            tray: Mutex::new(None),
            fullscreen_occluded: AtomicBool::new(false),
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

    win_desktop::set_click_through(&window, enabled)?;

    let state = app.state::<AppState>();
    let snapshot = state.update_modes(|modes| {
        modes.click_through = enabled;
    })?;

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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_mode_state_is_interactive_locked_and_particles_on() {
        let state = DesktopModeState::default();
        assert!(!state.click_through);
        assert!(state.layout_locked);
        assert!(state.particles_enabled);
    }

    #[test]
    fn mode_state_serializes_in_camel_case() {
        let state = DesktopModeState {
            click_through: true,
            layout_locked: false,
            particles_enabled: false,
        };
        let json = serde_json::to_string(&state).unwrap();
        assert!(json.contains("\"clickThrough\":true"));
        assert!(json.contains("\"layoutLocked\":false"));
        assert!(json.contains("\"particlesEnabled\":false"));
    }
}
