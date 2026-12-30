use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{TrayIcon, TrayIconBuilder};
use tauri::{AppHandle, Emitter, Manager};

use crate::error::DesktopError;
use crate::state::{
    AppState, DesktopModeState, EVENT_OPEN_GUIDE, EVENT_OPEN_SETTINGS, EVENT_OPEN_UPDATES,
    MAIN_WINDOW_LABEL, apply_click_through, apply_layout_locked, apply_particles_enabled,
    apply_widgets_hidden, reapply_desktop_layers,
};

#[derive(Default)]
pub struct QuitState {
    pub ready: AtomicBool,
    pub requested: AtomicBool,
}

/// No edits are possible before the main window subscribes and requests its store.
pub fn request_quit(app: &AppHandle) {
    let state = app.state::<QuitState>();
    if !state.ready.load(Ordering::Acquire) {
        app.exit(0);
        return;
    }
    state.requested.store(true, Ordering::Release);
    if let Err(err) = app.emit_to(MAIN_WINDOW_LABEL, "prepare-quit", ()) {
        tracing::error!(%err, "failed to request a journal flush; keeping the app open");
    }
}

const MENU_ID_TOGGLE_LOCK: &str = "toggle_lock";
const MENU_ID_TOGGLE_CLICK_THROUGH: &str = "toggle_click_through";
const MENU_ID_TOGGLE_PARTICLES: &str = "toggle_particles";
const MENU_ID_TOGGLE_HIDE_WIDGETS: &str = "toggle_hide_widgets";
const MENU_ID_OPEN_SETTINGS: &str = "open_settings";
const MENU_ID_OPEN_GUIDE: &str = "open_guide";
const MENU_ID_CHECK_UPDATES: &str = "check_updates";
const MENU_ID_REAPPLY_BOTTOM: &str = "reapply_bottom";
const MENU_ID_QUIT: &str = "quit";

/// Retained handles used to update tray labels and tooltip when state changes.
pub struct TrayMenuHandles {
    tray: TrayIcon,
    toggle_lock: MenuItem<tauri::Wry>,
    toggle_click_through: MenuItem<tauri::Wry>,
    toggle_particles: MenuItem<tauri::Wry>,
    toggle_hide_widgets: MenuItem<tauri::Wry>,
    check_updates: MenuItem<tauri::Wry>,
}

impl TrayMenuHandles {
    pub fn sync_labels(&self, state: DesktopModeState) -> Result<(), DesktopError> {
        let lock_label = if state.layout_locked {
            "解锁排版"
        } else {
            "锁定排版"
        };
        let click_label = if state.click_through {
            "关闭穿透模式"
        } else {
            "开启穿透模式"
        };
        let particles_label = if state.particles_enabled {
            "关闭氛围粒子动效"
        } else {
            "开启氛围粒子动效"
        };
        let hide_label = if state.widgets_hidden {
            "显示所有组件"
        } else {
            "隐藏所有组件（隐私模式）"
        };
        let tooltip = format!(
            "CozyDesk 暖系手账桌面 | {} | {} | {} | {}",
            if state.layout_locked {
                "已锁定"
            } else {
                "可编辑"
            },
            if state.click_through {
                "穿透中"
            } else {
                "可交互"
            },
            if state.particles_enabled {
                "动效开"
            } else {
                "动效关"
            },
            if state.widgets_hidden {
                "隐私隐藏"
            } else {
                "正常显示"
            }
        );

        self.toggle_lock
            .set_text(lock_label)
            .map_err(|err| DesktopError::Tray(err.to_string()))?;
        self.toggle_click_through
            .set_text(click_label)
            .map_err(|err| DesktopError::Tray(err.to_string()))?;
        self.toggle_particles
            .set_text(particles_label)
            .map_err(|err| DesktopError::Tray(err.to_string()))?;
        self.toggle_hide_widgets
            .set_text(hide_label)
            .map_err(|err| DesktopError::Tray(err.to_string()))?;
        self.tray
            .set_tooltip(Some(tooltip))
            .map_err(|err| DesktopError::Tray(err.to_string()))?;
        Ok(())
    }

    pub fn set_update_hint(&self, latest_version: Option<&str>) -> Result<(), DesktopError> {
        let label = match latest_version {
            Some(ver) => format!("发现新版本 v{ver}"),
            None => "检查更新".to_owned(),
        };
        self.check_updates
            .set_text(label)
            .map_err(|err| DesktopError::Tray(err.to_string()))
    }
}

/// Initializes the CozyDesk system tray icon and right-click context menu.
pub fn setup_tray(app: &AppHandle, initial_state: DesktopModeState) -> Result<(), DesktopError> {
    let lock_text = if initial_state.layout_locked {
        "解锁排版"
    } else {
        "锁定排版"
    };
    let click_text = if initial_state.click_through {
        "关闭穿透模式"
    } else {
        "开启穿透模式"
    };
    let particles_text = if initial_state.particles_enabled {
        "关闭氛围粒子动效"
    } else {
        "开启氛围粒子动效"
    };
    let hide_text = if initial_state.widgets_hidden {
        "显示所有组件"
    } else {
        "隐藏所有组件（隐私模式）"
    };

    let toggle_lock = MenuItem::with_id(app, MENU_ID_TOGGLE_LOCK, lock_text, true, None::<&str>)?;
    let toggle_click_through = MenuItem::with_id(
        app,
        MENU_ID_TOGGLE_CLICK_THROUGH,
        click_text,
        true,
        None::<&str>,
    )?;
    let toggle_particles = MenuItem::with_id(
        app,
        MENU_ID_TOGGLE_PARTICLES,
        particles_text,
        true,
        None::<&str>,
    )?;
    let toggle_hide_widgets = MenuItem::with_id(
        app,
        MENU_ID_TOGGLE_HIDE_WIDGETS,
        hide_text,
        true,
        None::<&str>,
    )?;
    let sep_mid = PredefinedMenuItem::separator(app)?;
    let open_settings = MenuItem::with_id(
        app,
        MENU_ID_OPEN_SETTINGS,
        "壁纸与外观设置",
        true,
        None::<&str>,
    )?;
    let open_guide = MenuItem::with_id(
        app,
        MENU_ID_OPEN_GUIDE,
        "使用教程与功能介绍",
        true,
        None::<&str>,
    )?;
    let check_updates =
        MenuItem::with_id(app, MENU_ID_CHECK_UPDATES, "检查更新", true, None::<&str>)?;
    let reapply_bottom = MenuItem::with_id(
        app,
        MENU_ID_REAPPLY_BOTTOM,
        "重新贴合桌面底层",
        true,
        None::<&str>,
    )?;
    let sep_end = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, MENU_ID_QUIT, "退出应用", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &toggle_lock,
            &toggle_click_through,
            &toggle_particles,
            &toggle_hide_widgets,
            &sep_mid,
            &open_settings,
            &open_guide,
            &check_updates,
            &reapply_bottom,
            &sep_end,
            &quit,
        ],
    )?;

    let icon = app
        .default_window_icon()
        .ok_or_else(|| DesktopError::Tray("missing default window icon".to_owned()))?
        .clone();

    let tray = TrayIconBuilder::with_id("cozydesk-tray")
        .icon(icon)
        .tooltip("CozyDesk 暖系手账桌面 | 已锁定 | 可交互")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app_handle, event| {
            handle_menu_event(app_handle, event.id().as_ref());
        })
        .build(app)?;

    let handles = TrayMenuHandles {
        tray,
        toggle_lock,
        toggle_click_through,
        toggle_particles,
        toggle_hide_widgets,
        check_updates,
    };
    handles.sync_labels(initial_state)?;

    app.state::<AppState>().set_tray_handles(handles)?;
    tracing::info!("system tray initialized");
    Ok(())
}

fn handle_menu_event(app: &AppHandle, id: &str) {
    match id {
        MENU_ID_TOGGLE_LOCK => {
            let next_locked = app
                .state::<AppState>()
                .snapshot()
                .map(|s| !s.layout_locked)
                .unwrap_or(true);
            if let Err(err) = apply_layout_locked(app, next_locked) {
                tracing::error!(%err, "failed to toggle layout lock from tray");
            }
        }
        MENU_ID_TOGGLE_CLICK_THROUGH => {
            let next_enabled = app
                .state::<AppState>()
                .snapshot()
                .map(|s| !s.click_through)
                .unwrap_or(false);
            if let Err(err) = apply_click_through(app, next_enabled) {
                tracing::error!(%err, "failed to toggle click-through from tray");
            }
        }
        MENU_ID_TOGGLE_PARTICLES => {
            let next_enabled = app
                .state::<AppState>()
                .snapshot()
                .map(|s| !s.particles_enabled)
                .unwrap_or(true);
            if let Err(err) = apply_particles_enabled(app, next_enabled) {
                tracing::error!(%err, "failed to toggle particles from tray");
            }
        }
        MENU_ID_TOGGLE_HIDE_WIDGETS => {
            let next_hidden = app
                .state::<AppState>()
                .snapshot()
                .map(|s| !s.widgets_hidden)
                .unwrap_or(false);
            if let Err(err) = apply_widgets_hidden(app, next_hidden) {
                tracing::error!(%err, "failed to toggle widgets hidden from tray");
            }
        }
        MENU_ID_OPEN_SETTINGS => {
            if app
                .state::<AppState>()
                .snapshot()
                .map(|s| s.click_through)
                .unwrap_or(false)
            {
                let _ = apply_click_through(app, false);
            }
            if let Err(err) = app.emit(EVENT_OPEN_SETTINGS, ()) {
                tracing::warn!(%err, "failed to emit open-settings event");
            }
        }
        MENU_ID_OPEN_GUIDE => {
            if app
                .state::<AppState>()
                .snapshot()
                .map(|s| s.click_through)
                .unwrap_or(false)
            {
                let _ = apply_click_through(app, false);
            }
            if let Err(err) = app.emit(EVENT_OPEN_GUIDE, ()) {
                tracing::warn!(%err, "failed to emit open-guide event");
            }
        }
        MENU_ID_CHECK_UPDATES => {
            if app
                .state::<AppState>()
                .snapshot()
                .map(|s| s.click_through)
                .unwrap_or(false)
            {
                let _ = apply_click_through(app, false);
            }
            if let Err(err) = app.emit(EVENT_OPEN_UPDATES, ()) {
                tracing::warn!(%err, "failed to emit open-updates event");
            }
        }
        MENU_ID_REAPPLY_BOTTOM => {
            if let Err(err) = reapply_desktop_layers(app) {
                tracing::error!(%err, "failed to reapply desktop layers from tray");
            }
        }
        MENU_ID_QUIT => request_quit(app),
        other => {
            tracing::warn!(menu_id = other, "unhandled tray menu event");
        }
    }
}
