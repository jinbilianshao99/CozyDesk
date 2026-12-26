//! Customizable global hotkeys with internal and OS-level conflict detection.
use std::collections::{HashMap, HashSet};
use std::str::FromStr;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

use crate::error::DesktopError;
use crate::state::{AppState, apply_click_through, apply_widgets_hidden};

pub const EVENT_SHORTCUT_ACTION: &str = "shortcut-action";

pub const ACTION_QUICK_CAPTURE: &str = "quickCapture";
pub const ACTION_NEW_MEMO: &str = "newMemo";
pub const ACTION_NEW_TODO: &str = "newTodo";
pub const ACTION_TOGGLE_FOCUS: &str = "toggleFocus";
pub const ACTION_TOGGLE_HIDE_WIDGETS: &str = "toggleHideWidgets";
pub const ACTION_TOGGLE_CLICK_THROUGH: &str = "toggleClickThrough";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutConfig {
    pub enabled: bool,
    pub bindings: HashMap<String, String>,
}

impl Default for ShortcutConfig {
    fn default() -> Self {
        let mut bindings = HashMap::new();
        bindings.insert(ACTION_QUICK_CAPTURE.to_owned(), "Alt+Space".to_owned());
        bindings.insert(ACTION_NEW_MEMO.to_owned(), "Ctrl+Alt+N".to_owned());
        bindings.insert(ACTION_NEW_TODO.to_owned(), "Ctrl+Alt+T".to_owned());
        bindings.insert(ACTION_TOGGLE_FOCUS.to_owned(), "Ctrl+Alt+F".to_owned());
        bindings.insert(
            ACTION_TOGGLE_HIDE_WIDGETS.to_owned(),
            "Ctrl+Alt+H".to_owned(),
        );
        bindings.insert(
            ACTION_TOGGLE_CLICK_THROUGH.to_owned(),
            "Ctrl+Alt+L".to_owned(),
        );
        Self {
            enabled: true,
            bindings,
        }
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutApplyResult {
    pub registered: Vec<String>,
    pub conflicts: Vec<ShortcutConflict>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutConflict {
    pub action: String,
    pub shortcut: String,
    pub reason: String,
}

const KNOWN_ACTIONS: &[&str] = &[
    ACTION_QUICK_CAPTURE,
    ACTION_NEW_MEMO,
    ACTION_NEW_TODO,
    ACTION_TOGGLE_FOCUS,
    ACTION_TOGGLE_HIDE_WIDGETS,
    ACTION_TOGGLE_CLICK_THROUGH,
];

fn normalize_shortcut_key(raw: &str) -> String {
    raw.split('+')
        .map(|part| part.trim().to_ascii_lowercase())
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("+")
}

/// Validates shortcut bindings for empty/unknown actions and duplicate combinations.
pub fn validate_bindings(config: &ShortcutConfig) -> Vec<ShortcutConflict> {
    let mut conflicts = Vec::new();
    let mut seen: HashMap<String, String> = HashMap::new();

    for &action in KNOWN_ACTIONS {
        let Some(raw) = config.bindings.get(action) else {
            continue;
        };
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let normalized = normalize_shortcut_key(trimmed);
        if Shortcut::from_str(trimmed).is_err() {
            conflicts.push(ShortcutConflict {
                action: action.to_owned(),
                shortcut: trimmed.to_owned(),
                reason: "快捷键格式无效".to_owned(),
            });
            continue;
        }
        if let Some(existing) = seen.insert(normalized, action.to_owned()) {
            conflicts.push(ShortcutConflict {
                action: action.to_owned(),
                shortcut: trimmed.to_owned(),
                reason: format!("与「{existing}」快捷键冲突"),
            });
        }
    }

    conflicts
}

/// Registers the requested global shortcuts on the OS, reporting any conflicts
/// cleanly without aborting other valid bindings.
pub fn apply_shortcuts(
    app: &AppHandle,
    config: &ShortcutConfig,
) -> Result<ShortcutApplyResult, DesktopError> {
    let manager = app.global_shortcut();
    let _ = manager.unregister_all();

    if !config.enabled {
        return Ok(ShortcutApplyResult {
            registered: Vec::new(),
            conflicts: Vec::new(),
        });
    }

    let mut conflicts = validate_bindings(config);
    let conflicted_actions: HashSet<String> = conflicts.iter().map(|c| c.action.clone()).collect();
    let mut registered = Vec::new();

    for &action in KNOWN_ACTIONS {
        if conflicted_actions.contains(action) {
            continue;
        }
        let Some(raw) = config.bindings.get(action) else {
            continue;
        };
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(shortcut) = Shortcut::from_str(trimmed) else {
            continue;
        };

        let action_name = action.to_owned();
        let res = manager.on_shortcut(shortcut, move |app_handle, _shortcut, event| {
            if event.state() != ShortcutState::Pressed {
                return;
            }
            dispatch_shortcut_action(app_handle, &action_name);
        });

        match res {
            Ok(()) => {
                registered.push(action.to_owned());
            }
            Err(err) => {
                conflicts.push(ShortcutConflict {
                    action: action.to_owned(),
                    shortcut: trimmed.to_owned(),
                    reason: format!("可能已被其他软件占用（{err}）"),
                });
            }
        }
    }

    tracing::info!(
        registered = registered.len(),
        conflicts = conflicts.len(),
        "updated global shortcuts"
    );
    Ok(ShortcutApplyResult {
        registered,
        conflicts,
    })
}

fn dispatch_shortcut_action(app: &AppHandle, action: &str) {
    match action {
        ACTION_TOGGLE_HIDE_WIDGETS => {
            let next_hidden = app
                .state::<AppState>()
                .snapshot()
                .map(|s| !s.widgets_hidden)
                .unwrap_or(false);
            if let Err(err) = apply_widgets_hidden(app, next_hidden) {
                tracing::error!(%err, "failed to toggle widgets visibility via shortcut");
            }
        }
        ACTION_TOGGLE_CLICK_THROUGH => {
            let next_enabled = app
                .state::<AppState>()
                .snapshot()
                .map(|s| !s.click_through)
                .unwrap_or(false);
            if let Err(err) = apply_click_through(app, next_enabled) {
                tracing::error!(%err, "failed to toggle click-through via shortcut");
            }
        }
        other => {
            // Ensure main window accepts clicks when opening quick capture / memo / todo / focus.
            if let Ok(snapshot) = app.state::<AppState>().snapshot() {
                if snapshot.click_through {
                    let _ = apply_click_through(app, false);
                }
                if other == ACTION_TOGGLE_FOCUS && snapshot.widgets_hidden {
                    let _ = apply_widgets_hidden(app, false);
                }
            }
            if let Err(err) = app.emit(EVENT_SHORTCUT_ACTION, other) {
                tracing::warn!(%err, action = other, "failed to emit shortcut-action event");
            }
        }
    }
}

/// Parses optional `shortcuts` object from the loaded `store.json`.
pub fn config_from_store(store: Option<&serde_json::Value>) -> ShortcutConfig {
    store
        .and_then(|v| v.get("shortcuts"))
        .and_then(|s| serde_json::from_value::<ShortcutConfig>(s.clone()).ok())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_shortcuts_have_no_conflicts() {
        let cfg = ShortcutConfig::default();
        assert!(validate_bindings(&cfg).is_empty());
    }

    #[test]
    fn detects_duplicate_and_invalid_shortcuts() {
        let mut cfg = ShortcutConfig::default();
        cfg.bindings
            .insert(ACTION_NEW_MEMO.to_owned(), "alt + space".to_owned());
        cfg.bindings
            .insert(ACTION_NEW_TODO.to_owned(), "NotARealKey+++".to_owned());
        let conflicts = validate_bindings(&cfg);
        assert_eq!(conflicts.len(), 2);
        assert!(conflicts.iter().any(|c| c.action == ACTION_NEW_TODO));
    }
}
