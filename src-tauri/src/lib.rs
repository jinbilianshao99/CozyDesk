mod commands;
mod error;
mod state;
mod storage;
mod tray;
mod wallpaper;
mod win_desktop;

use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;
use tracing_subscriber::EnvFilter;

use crate::state::{AppState, MAIN_WINDOW_LABEL};

fn init_tracing() {
    let filter =
        EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("cozydesk=info,info"));
    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .try_init();
}

/// Boots the CozyDesk Tauri v2 desktop application.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    init_tracing();

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_notification::init())
        .manage(AppState::default())
        .setup(|app| {
            let initial_state = app.state::<AppState>().snapshot()?;

            if let Err(err) = tray::setup_tray(app.handle(), initial_state) {
                tracing::error!(%err, "failed to initialize system tray");
                return Err(Box::new(err));
            }

            if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
                if let Err(err) = win_desktop::attach_desktop_bottom(&window) {
                    tracing::error!(%err, "failed to attach main window to desktop bottom");
                }
            } else {
                tracing::error!(
                    label = MAIN_WINDOW_LABEL,
                    "main window missing during setup"
                );
            }

            wallpaper::authorize_builtin_wallpapers_scope(app.handle());
            state::spawn_fullscreen_watcher(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::set_click_through,
            commands::set_layout_locked,
            commands::set_particles_enabled,
            commands::get_desktop_state,
            commands::get_fullscreen_state,
            commands::reapply_desktop_bottom,
            commands::load_store,
            commands::save_store,
            commands::list_builtin_wallpapers,
            commands::pick_and_import_wallpaper,
            commands::sync_system_wallpaper,
            commands::get_autostart_enabled,
            commands::set_autostart_enabled,
            commands::send_gentle_notification,
            commands::export_store_backup,
            commands::import_store_backup,
        ]);

    if let Err(err) = builder.run(tauri::generate_context!()) {
        tracing::error!(%err, "fatal error while running CozyDesk");
    }
}
