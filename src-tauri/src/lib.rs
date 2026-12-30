mod backup;
mod commands;
mod error;
mod shortcuts;
mod state;
mod storage;
mod tray;
mod updater;
mod wallpaper;
mod win_desktop;

use tauri::Manager;
use tauri_plugin_autostart::MacosLauncher;
use tracing_subscriber::EnvFilter;

use crate::state::{AppState, MAIN_WINDOW_LABEL, WALLPAPER_WINDOW_LABEL};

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

    // In the common case reject a second launch before creating either WebView.
    let instance = match storage::default_store_path() {
        Some(path) => match storage::lock_instance(&path) {
            Ok(Some(lock)) => Some(lock),
            Ok(None) => {
                tracing::info!("CozyDesk is already running");
                return;
            }
            Err(err) => {
                tracing::error!(%err, "cannot acquire the journal lock");
                return;
            }
        },
        None => None,
    };

    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .manage(AppState::default())
        .manage(storage::RecoveryNotice::default())
        .manage(tray::QuitState::default())
        .on_window_event(|window, event| {
            if window.label() == MAIN_WINDOW_LABEL
                && let tauri::WindowEvent::CloseRequested { api, .. } = event
            {
                api.prevent_close();
                tray::request_quit(window.app_handle());
            }
        })
        .setup(move |app| {
            let lock = match instance {
                Some(lock) => lock,
                None => storage::lock_instance(&storage::resolve_store_path(app.handle())?)?
                    .ok_or("CozyDesk is already running")?,
            };
            app.manage(lock);
            // Authorize built-in wallpaper assets before the wallpaper webview initializes.
            wallpaper::authorize_builtin_wallpapers_scope(app.handle());

            // Pre-load initial wallpaper settings so the wallpaper window mounts with the
            // right visibility and avoids flashing opaque cream over native transparent mode.
            let (initial_is_transparent, initial_shortcuts) =
                match storage::load_store(app.handle()) {
                    Ok(Some(store)) => {
                        let app_state = app.state::<AppState>();
                        let transparent = if let Some(wp) = store.get("wallpaper").cloned() {
                            let transparent = state::is_wallpaper_mode_transparent(Some(&wp));
                            app_state.set_wallpaper_state(wp)?;
                            transparent
                        } else {
                            false
                        };
                        let shortcut_cfg = shortcuts::config_from_store(Some(&store));
                        app_state.set_initial_store_cache(store)?;
                        (transparent, shortcut_cfg)
                    }
                    Ok(None) => (false, shortcuts::ShortcutConfig::default()),
                    Err(err) => {
                        tracing::warn!(%err, "initial store read failed; main window will retry");
                        (false, shortcuts::ShortcutConfig::default())
                    }
                };

            // CRITICAL ORDER: embed `wallpaper` beneath SHELLDLL_DefView FIRST (sending 0x052C
            // can relocate SHELLDLL_DefView), then attach `main` to the desktop owner layer.
            let wallpaper_behind_icons =
                if let Some(wp_window) = app.get_webview_window(WALLPAPER_WINDOW_LABEL) {
                    match win_desktop::attach_wallpaper_layer(&wp_window, !initial_is_transparent) {
                        Ok(attached) => attached,
                        Err(err) => {
                            tracing::error!(%err, "failed to attach wallpaper window to WorkerW");
                            false
                        }
                    }
                } else {
                    tracing::warn!(
                        label = WALLPAPER_WINDOW_LABEL,
                        "wallpaper window missing during setup"
                    );
                    false
                };

            let initial_state = app
                .state::<AppState>()
                .set_wallpaper_behind_icons(wallpaper_behind_icons)?;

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

            state::spawn_fullscreen_watcher(app.handle().clone());
            state::spawn_cursor_passthrough_watcher(app.handle().clone());
            if let Err(err) = shortcuts::apply_shortcuts(app.handle(), &initial_shortcuts) {
                tracing::warn!(%err, "failed to register initial global shortcuts");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::set_click_through,
            commands::set_layout_locked,
            commands::set_particles_enabled,
            commands::set_widgets_hidden,
            commands::get_desktop_state,
            commands::get_fullscreen_state,
            commands::get_wallpaper_state,
            commands::sync_wallpaper_state,
            commands::set_interactive_regions,
            commands::reapply_desktop_bottom,
            commands::load_store,
            commands::take_recovery_notice,
            commands::finish_quit,
            commands::save_store,
            commands::list_builtin_wallpapers,
            commands::pick_and_import_wallpaper,
            commands::sync_system_wallpaper,
            commands::get_autostart_enabled,
            commands::set_autostart_enabled,
            commands::send_gentle_notification,
            commands::export_store_backup,
            commands::import_store_backup,
            commands::restore_store_backup,
            commands::list_history_backups,
            commands::create_history_backup,
            commands::preview_history_backup,
            commands::pick_backup_folder,
            commands::apply_global_shortcuts,
            commands::get_app_version,
            commands::check_for_updates,
            commands::download_update_installer,
            commands::cancel_update_download,
            commands::install_downloaded_update,
            commands::open_external_url,
        ]);

    let app = match builder.build(tauri::generate_context!()) {
        Ok(app) => app,
        Err(err) => {
            tracing::error!(%err, "fatal error while building CozyDesk");
            return;
        }
    };

    app.run(|app_handle, event| {
        if let tauri::RunEvent::Exit = event {
            app_handle.state::<AppState>().signal_shutdown();
            if let Some(wp_window) = app_handle.get_webview_window(WALLPAPER_WINDOW_LABEL) {
                win_desktop::detach_wallpaper_layer(&wp_window);
            }
        }
    });
}
