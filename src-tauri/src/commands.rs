use std::path::Path;
use std::sync::atomic::Ordering;

use serde_json::Value;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt as AutostartManagerExt;
use tauri_plugin_notification::NotificationExt;

use crate::error::DesktopError;
use crate::state::{
    AppState, DesktopModeState, InteractiveRect, apply_click_through, apply_interactive_regions,
    apply_layout_locked, apply_particles_enabled, apply_wallpaper_state, apply_widgets_hidden,
    reapply_desktop_layers,
};
use crate::updater::{self, DownloadedUpdateInfo, UpdateCheckResult};
use crate::wallpaper::{self, BuiltinWallpaper, ImportedWallpaper};
use crate::win_desktop;
use crate::{backup, shortcuts, storage, tray::QuitState};

/// Toggles native click-through mode (`WS_EX_TRANSPARENT`).
#[tauri::command]
pub fn set_click_through(app: AppHandle, enabled: bool) -> Result<DesktopModeState, DesktopError> {
    apply_click_through(&app, enabled)
}

/// Toggles layout lock mode between locked viewing and unlocked editing.
#[tauri::command]
pub fn set_layout_locked(app: AppHandle, locked: bool) -> Result<DesktopModeState, DesktopError> {
    apply_layout_locked(&app, locked)
}

/// Toggles ambient background particle animations.
#[tauri::command]
pub fn set_particles_enabled(
    app: AppHandle,
    enabled: bool,
) -> Result<DesktopModeState, DesktopError> {
    apply_particles_enabled(&app, enabled)
}

/// Temporarily hides or shows all journal widgets (screen-sharing / privacy mode).
#[tauri::command]
pub fn set_widgets_hidden(app: AppHandle, hidden: bool) -> Result<DesktopModeState, DesktopError> {
    apply_widgets_hidden(&app, hidden)
}

/// Returns the current CozyDesk desktop interaction modes.
#[tauri::command]
pub fn get_desktop_state(state: State<'_, AppState>) -> Result<DesktopModeState, DesktopError> {
    state.snapshot()
}

/// Returns whether a fullscreen foreground application is currently covering a monitor.
#[tauri::command]
pub fn get_fullscreen_state(state: State<'_, AppState>) -> bool {
    state.is_fullscreen_occluded()
}

/// Returns the last synced wallpaper configuration JSON, if available.
#[tauri::command]
pub fn get_wallpaper_state(state: State<'_, AppState>) -> Result<Option<Value>, DesktopError> {
    state.get_wallpaper_state()
}

/// Synchronizes wallpaper settings to the dedicated `wallpaper` window via Tauri event.
#[tauri::command]
pub fn sync_wallpaper_state(app: AppHandle, wallpaper: Value) -> Result<(), DesktopError> {
    apply_wallpaper_state(&app, wallpaper)
}

/// Updates the interactive screen-space hit-test rectangles reported by `main`.
#[tauri::command]
pub fn set_interactive_regions(
    app: AppHandle,
    full_interactive: bool,
    regions: Vec<InteractiveRect>,
) -> Result<(), DesktopError> {
    apply_interactive_regions(&app, full_interactive, regions)
}

/// Re-attaches `wallpaper` beneath desktop icons first, then re-applies `main` desktop-bottom state.
#[tauri::command]
pub fn reapply_desktop_bottom(app: AppHandle) -> Result<(), DesktopError> {
    let _ = reapply_desktop_layers(&app)?;
    Ok(())
}

/// Reads persisted CozyDesk journal data from `%APPDATA%\CozyDesk\store.json`,
/// serving the startup cached snapshot once to avoid duplicate disk I/O.
#[tauri::command]
pub async fn load_store(app: AppHandle) -> Result<Option<Value>, DesktopError> {
    app.state::<QuitState>()
        .ready
        .store(true, Ordering::Release);
    if let Some(cached) = app.state::<AppState>().take_initial_store_cache()? {
        return Ok(Some(cached));
    }

    tauri::async_runtime::spawn_blocking(move || storage::load_store(&app))
        .await
        .map_err(|err| DesktopError::Storage {
            operation: "load_spawn_blocking",
            detail: err.to_string(),
        })?
}

/// Writes CozyDesk journal data atomically to `%APPDATA%\CozyDesk\store.json`
/// off the main event-loop thread, serialized by `store_io_lock`.
#[tauri::command]
pub async fn save_store(app: AppHandle, data: Value) -> Result<Option<Value>, DesktopError> {
    let state = app.state::<AppState>();
    state.clear_initial_store_cache()?;
    let io_lock = state.store_io_lock();
    let path = storage::resolve_store_path(&app)?;

    tauri::async_runtime::spawn_blocking(move || {
        let _guard = io_lock.lock().map_err(|_| DesktopError::StateLock)?;
        storage::save_store_to_path(&path, &data)?;
        let today = backup::current_date_key();
        // A failed secondary copy must never block quitting after a successful save.
        let status = match backup::write_daily_backup(&path, &data, &today, false) {
            Ok(None) => None,
            Ok(Some(_)) => Some(serde_json::json!({"warning": null})),
            Err(err) => {
                tracing::warn!(%err, "failed to write automatic daily backup");
                Some(serde_json::json!({"warning": err.to_string()}))
            }
        };
        Ok(status)
    })
    .await
    .map_err(|err| DesktopError::Storage {
        operation: "save_spawn_blocking",
        detail: err.to_string(),
    })?
}

/// Opens a native file dialog to pick an image (PNG/JPG/WebP) or video (MP4/WebM)
/// and copies it into `%APPDATA%\CozyDesk\wallpapers`.
#[tauri::command]
pub async fn pick_and_import_wallpaper(
    app: AppHandle,
) -> Result<Option<ImportedWallpaper>, DesktopError> {
    let dest_dir = wallpaper::resolve_wallpapers_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || {
        let Some(selected) = wallpaper::pick_wallpaper_file_dialog()? else {
            return Ok(None);
        };
        let imported = wallpaper::import_wallpaper_from_path(&selected, &dest_dir)?;
        Ok(Some(imported))
    })
    .await
    .map_err(|err| DesktopError::Wallpaper {
        operation: "spawn_blocking",
        detail: err.to_string(),
    })?
}

/// Scans the built-in `data/` directory off the main thread and returns categorized wallpapers.
#[tauri::command]
pub async fn list_builtin_wallpapers(
    app: AppHandle,
) -> Result<Vec<BuiltinWallpaper>, DesktopError> {
    tauri::async_runtime::spawn_blocking(move || wallpaper::list_builtin_wallpapers(&app))
        .await
        .map_err(|err| DesktopError::Wallpaper {
            operation: "list_builtin_spawn_blocking",
            detail: err.to_string(),
        })?
}

/// Synchronizes the Windows static desktop wallpaper to an imported or built-in image
/// via `SystemParametersInfoW` off the main thread.
#[tauri::command]
pub async fn sync_system_wallpaper(app: AppHandle, path: String) -> Result<(), DesktopError> {
    let mut allowed_dirs = Vec::new();
    if let Ok(managed_dir) = wallpaper::resolve_wallpapers_dir(&app) {
        allowed_dirs.push(managed_dir);
    }
    if let Some(builtin_dir) = wallpaper::resolve_builtin_wallpapers_dir(&app) {
        allowed_dirs.push(builtin_dir);
    }

    tauri::async_runtime::spawn_blocking(move || {
        let validated =
            wallpaper::validate_allowed_wallpaper_path(Path::new(&path), &allowed_dirs)?;
        win_desktop::set_system_wallpaper(&validated)
    })
    .await
    .map_err(|err| DesktopError::Wallpaper {
        operation: "sync_system_spawn_blocking",
        detail: err.to_string(),
    })?
}

/// Queries whether CozyDesk is configured to launch automatically at login.
#[tauri::command]
pub fn get_autostart_enabled(app: AppHandle) -> Result<bool, DesktopError> {
    app.autolaunch()
        .is_enabled()
        .map_err(|err| DesktopError::System {
            operation: "autostart.is_enabled",
            detail: err.to_string(),
        })
}

/// Enables or disables launch-at-login via `tauri-plugin-autostart`.
#[tauri::command]
pub fn set_autostart_enabled(app: AppHandle, enabled: bool) -> Result<bool, DesktopError> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|err| DesktopError::System {
        operation: "autostart.set_enabled",
        detail: err.to_string(),
    })?;
    manager.is_enabled().map_err(|err| DesktopError::System {
        operation: "autostart.is_enabled",
        detail: err.to_string(),
    })
}

/// Displays a gentle native OS notification (used when Pomodoro sessions finish).
#[tauri::command]
pub fn send_gentle_notification(
    app: AppHandle,
    title: String,
    body: String,
) -> Result<(), DesktopError> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|err| DesktopError::System {
            operation: "notification.show",
            detail: err.to_string(),
        })
}

/// Opens a native save dialog and writes a JSON backup snapshot of CozyDesk data.
#[tauri::command]
pub async fn export_store_backup(data: Value) -> Result<Option<String>, DesktopError> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(target_path) = storage::pick_backup_export_dialog()? else {
            return Ok(None);
        };
        let sanitized = backup::sanitize_for_export(&data);
        storage::save_store_to_path(&target_path, &sanitized)?;
        Ok(Some(target_path.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|err| DesktopError::Storage {
        operation: "export_spawn_blocking",
        detail: err.to_string(),
    })?
}

/// Preview only. The journal stays unchanged until the user confirms replacement.
#[tauri::command]
pub async fn import_store_backup(
    app: AppHandle,
    undo: bool,
) -> Result<Option<Value>, DesktopError> {
    tauri::async_runtime::spawn_blocking(move || {
        let source_path = if undo {
            let path = storage::resolve_store_path(&app)?.with_file_name(backup::BEFORE_IMPORT);
            if !path.try_exists().map_err(|err| DesktopError::Storage {
                operation: "undo_import",
                detail: err.to_string(),
            })? {
                return Err(DesktopError::Storage {
                    operation: "undo_import",
                    detail: "暂无导入前的恢复点".to_owned(),
                });
            }
            path
        } else if let Some(selected) = storage::pick_backup_import_dialog()? {
            selected
        } else {
            return Ok(None);
        };
        backup::read(&source_path).map(Some)
    })
    .await
    .map_err(|err| DesktopError::Storage {
        operation: "import_spawn_blocking",
        detail: err.to_string(),
    })?
}

#[tauri::command]
pub async fn restore_store_backup(app: AppHandle, data: Value) -> Result<(), DesktopError> {
    let path = storage::resolve_store_path(&app)?;
    let state = app.state::<AppState>();
    state.clear_initial_store_cache()?;
    let lock = state.store_io_lock();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = lock.lock().map_err(|_| DesktopError::StateLock)?;
        // Preserve today's independent history when rolling back to an older day.
        backup::restore(&path, &data)
    })
    .await
    .map_err(|err| DesktopError::Storage {
        operation: "restore_backup",
        detail: err.to_string(),
    })?
}

/// Lists up to 30 daily automatic history backups sorted newest-first.
#[tauri::command]
pub async fn list_history_backups(
    app: AppHandle,
) -> Result<Vec<backup::HistoryBackupEntry>, DesktopError> {
    let path = storage::resolve_store_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || backup::list_history_backups(&path))
        .await
        .map_err(|err| DesktopError::Storage {
            operation: "list_history_spawn_blocking",
            detail: err.to_string(),
        })?
}

/// Forces creation/refresh of today's history snapshot and returns the updated list.
#[tauri::command]
pub async fn create_history_backup(
    app: AppHandle,
    data: Value,
) -> Result<Vec<backup::HistoryBackupEntry>, DesktopError> {
    let path = storage::resolve_store_path(&app)?;
    let lock = app.state::<AppState>().store_io_lock();
    tauri::async_runtime::spawn_blocking(move || {
        let _guard = lock.lock().map_err(|_| DesktopError::StateLock)?;
        let today = backup::current_date_key();
        backup::write_daily_backup(&path, &data, &today, true)?;
        backup::list_history_backups(&path)
    })
    .await
    .map_err(|err| DesktopError::Storage {
        operation: "create_history_spawn_blocking",
        detail: err.to_string(),
    })?
}

/// Safely loads and validates a named daily history backup for preview before restore.
#[tauri::command]
pub async fn preview_history_backup(
    app: AppHandle,
    file_name: String,
) -> Result<Value, DesktopError> {
    let path = storage::resolve_store_path(&app)?;
    tauri::async_runtime::spawn_blocking(move || backup::read_history_backup(&path, &file_name))
        .await
        .map_err(|err| DesktopError::Storage {
            operation: "preview_history_spawn_blocking",
            detail: err.to_string(),
        })?
}

/// Opens a native folder picker for mirroring daily automatic backups (e.g. OneDrive).
#[tauri::command]
pub async fn pick_backup_folder() -> Result<Option<String>, DesktopError> {
    tauri::async_runtime::spawn_blocking(|| {
        storage::pick_backup_folder_dialog()
            .map(|opt| opt.map(|p| p.to_string_lossy().into_owned()))
    })
    .await
    .map_err(|err| DesktopError::Storage {
        operation: "pick_backup_folder_spawn_blocking",
        detail: err.to_string(),
    })?
}

/// Applies customizable global shortcut bindings and returns any conflicts detected.
#[tauri::command]
pub fn apply_global_shortcuts(
    app: AppHandle,
    config: shortcuts::ShortcutConfig,
) -> Result<shortcuts::ShortcutApplyResult, DesktopError> {
    shortcuts::apply_shortcuts(&app, &config)
}

#[tauri::command]
pub fn take_recovery_notice(
    notice: State<'_, storage::RecoveryNotice>,
) -> Result<Option<String>, DesktopError> {
    Ok(notice.0.lock().map_err(|_| DesktopError::StateLock)?.take())
}

/// Only the main window may acknowledge a pending native quit request.
#[tauri::command]
pub async fn finish_quit(
    app: AppHandle,
    window: tauri::WebviewWindow,
    saved: bool,
) -> Result<(), DesktopError> {
    if window.label() != crate::state::MAIN_WINDOW_LABEL
        || !app
            .state::<QuitState>()
            .requested
            .swap(false, Ordering::AcqRel)
    {
        return Err(DesktopError::Tray("没有待处理的退出请求".into()));
    }
    if saved {
        let path = storage::resolve_store_path(&app)?;
        let lock = app.state::<AppState>().store_io_lock();
        tauri::async_runtime::spawn_blocking(move || {
            let _guard = lock.lock().map_err(|_| DesktopError::StateLock)?;
            // The primary save has already succeeded. A secondary snapshot
            // failure must not permanently trap the user in the application.
            if let Err(err) = backup::checkpoint(&path) {
                tracing::warn!(%err, "could not refresh the exit recovery point");
            }
            Ok::<(), DesktopError>(())
        })
        .await
        .map_err(|err| DesktopError::Tray(err.to_string()))??;
    }
    app.exit(0);
    Ok(())
}

/// Returns the compile-time CozyDesk package version string.
#[tauri::command]
pub fn get_app_version() -> String {
    updater::current_app_version().to_owned()
}

/// Checks GitHub Releases (`latest.json` CDN primary, REST API fallback) for a newer release
/// and syncs the system tray menu hint if an update is available.
#[tauri::command]
pub async fn check_for_updates(
    app: AppHandle,
    mirror_prefix: Option<String>,
) -> Result<UpdateCheckResult, DesktopError> {
    let result = updater::check_for_updates(mirror_prefix).await?;
    let hint = result.has_update.then_some(result.latest_version.as_str());
    app.state::<AppState>().sync_tray_update_hint(hint);
    Ok(result)
}

/// Downloads a verified release installer from GitHub Releases (or user-configured mirror)
/// while emitting streaming progress events and checking SHA-256 integrity.
#[tauri::command]
pub async fn download_update_installer(
    app: AppHandle,
    version: String,
    asset_url: String,
    asset_name: String,
    expected_sha256: Option<String>,
    mirror_prefix: Option<String>,
) -> Result<DownloadedUpdateInfo, DesktopError> {
    updater::download_update_installer(
        &app,
        version,
        asset_url,
        asset_name,
        expected_sha256,
        mirror_prefix,
    )
    .await
}

/// Cancels an active update installer download if one is running.
#[tauri::command]
pub fn cancel_update_download(state: State<'_, AppState>) {
    state.cancel_update_download();
}

/// Launches the previously downloaded & verified Windows installer and exits CozyDesk cleanly.
#[tauri::command]
pub fn install_downloaded_update(app: AppHandle) -> Result<(), DesktopError> {
    updater::install_downloaded_update(&app)
}

/// Opens a validated CozyDesk GitHub Releases URL in the system default browser.
#[tauri::command]
pub fn open_external_url(url: String) -> Result<(), DesktopError> {
    updater::open_external_url(&url)
}
