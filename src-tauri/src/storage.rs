use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tauri::{AppHandle, Manager};

use crate::error::DesktopError;

const APP_DIR_NAME: &str = "CozyDesk";
const STORE_FILE_NAME: &str = "store.json";
const MAX_STORE_BYTES: u64 = 10 * 1024 * 1024; // 10 MiB safety guard

/// Resolves `%APPDATA%\CozyDesk\store.json`, falling back to Tauri's `app_data_dir`
/// if `APPDATA` is unavailable.
pub fn resolve_store_path(app: &AppHandle) -> Result<PathBuf, DesktopError> {
    if let Some(appdata) = std::env::var_os("APPDATA")
        && !appdata.is_empty()
    {
        return Ok(PathBuf::from(appdata)
            .join(APP_DIR_NAME)
            .join(STORE_FILE_NAME));
    }

    let fallback_dir = app
        .path()
        .app_data_dir()
        .map_err(|err| DesktopError::Storage {
            operation: "resolve_store_path",
            detail: err.to_string(),
        })?;
    Ok(fallback_dir.join(STORE_FILE_NAME))
}

/// Loads the persisted JSON object from disk.
///
/// Returns `Ok(None)` when the file does not exist yet or after safely backing up
/// a corrupted / non-object file so the application can recover cleanly.
pub fn load_store_from_path(path: &Path) -> Result<Option<Value>, DesktopError> {
    if !path.exists() {
        return Ok(None);
    }

    let metadata = fs::metadata(path).map_err(|err| DesktopError::Storage {
        operation: "metadata",
        detail: err.to_string(),
    })?;
    if metadata.len() > MAX_STORE_BYTES {
        return Err(DesktopError::Storage {
            operation: "size_check",
            detail: format!(
                "store.json exceeds limit ({} > {MAX_STORE_BYTES} bytes)",
                metadata.len()
            ),
        });
    }

    let raw = fs::read_to_string(path).map_err(|err| DesktopError::Storage {
        operation: "read",
        detail: err.to_string(),
    })?;

    match serde_json::from_str::<Value>(&raw) {
        Ok(value) if value.is_object() => Ok(Some(value)),
        Ok(_) => {
            backup_corrupt_store(path, "JSON root is not an object");
            Ok(None)
        }
        Err(err) => {
            backup_corrupt_store(path, &err.to_string());
            Ok(None)
        }
    }
}

/// Atomically persists a JSON object to `path` via a sibling `.tmp` file.
pub fn save_store_to_path(path: &Path, data: &Value) -> Result<(), DesktopError> {
    if !data.is_object() {
        return Err(DesktopError::Storage {
            operation: "validate",
            detail: "store payload must be a JSON object".to_owned(),
        });
    }

    let bytes = serde_json::to_vec_pretty(data).map_err(|err| DesktopError::Storage {
        operation: "serialize",
        detail: err.to_string(),
    })?;

    if bytes.len() as u64 > MAX_STORE_BYTES {
        return Err(DesktopError::Storage {
            operation: "size_check",
            detail: format!(
                "serialized store exceeds limit ({} > {MAX_STORE_BYTES} bytes)",
                bytes.len()
            ),
        });
    }

    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|err| DesktopError::Storage {
            operation: "create_dir_all",
            detail: err.to_string(),
        })?;
    }

    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, &bytes).map_err(|err| DesktopError::Storage {
        operation: "write_tmp",
        detail: err.to_string(),
    })?;

    if let Err(err) = fs::rename(&tmp_path, path) {
        let _ = fs::remove_file(&tmp_path);
        return Err(DesktopError::Storage {
            operation: "rename",
            detail: err.to_string(),
        });
    }

    Ok(())
}

fn backup_corrupt_store(path: &Path, reason: &str) {
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let backup_name = format!("{STORE_FILE_NAME}.corrupt.{timestamp}.bak");
    let backup_path = path.with_file_name(backup_name);
    match fs::rename(path, &backup_path) {
        Ok(()) => {
            tracing::warn!(
                reason,
                backup = %backup_path.display(),
                "backed up corrupted store.json and starting fresh"
            );
        }
        Err(err) => {
            tracing::warn!(
                reason,
                %err,
                path = %path.display(),
                "failed to back up corrupted store.json; starting fresh"
            );
        }
    }
}

/// Loads `%APPDATA%\CozyDesk\store.json` for the running Tauri application.
pub fn load_store(app: &AppHandle) -> Result<Option<Value>, DesktopError> {
    let path = resolve_store_path(app)?;
    let data = load_store_from_path(&path)?;
    tracing::info!(path = %path.display(), found = data.is_some(), "loaded store.json");
    Ok(data)
}

/// Saves `%APPDATA%\CozyDesk\store.json` for the running Tauri application.
pub fn save_store(app: &AppHandle, data: &Value) -> Result<(), DesktopError> {
    let path = resolve_store_path(app)?;
    save_store_to_path(&path, data)?;
    tracing::debug!(path = %path.display(), "saved store.json");
    Ok(())
}

/// Strictly loads and validates a user-chosen JSON backup file without mutating
/// or deleting the source file when invalid.
pub fn load_backup_from_path(path: &Path) -> Result<Value, DesktopError> {
    if !path.is_file() {
        return Err(DesktopError::Storage {
            operation: "validate_backup",
            detail: "备份文件不存在或不是有效文件".to_owned(),
        });
    }

    let metadata = fs::metadata(path).map_err(|err| DesktopError::Storage {
        operation: "backup_metadata",
        detail: err.to_string(),
    })?;
    if metadata.len() > MAX_STORE_BYTES {
        return Err(DesktopError::Storage {
            operation: "backup_size_check",
            detail: format!(
                "备份文件超过大小限制 ({} > {MAX_STORE_BYTES} bytes)",
                metadata.len()
            ),
        });
    }

    let raw = fs::read_to_string(path).map_err(|err| DesktopError::Storage {
        operation: "backup_read",
        detail: err.to_string(),
    })?;
    let value: Value = serde_json::from_str(&raw).map_err(|err| DesktopError::Storage {
        operation: "backup_parse",
        detail: format!("JSON 格式无效: {err}"),
    })?;
    if !value.is_object() {
        return Err(DesktopError::Storage {
            operation: "backup_validate",
            detail: "备份 JSON 根节点必须是对象".to_owned(),
        });
    }

    Ok(value)
}

#[cfg(windows)]
pub fn pick_backup_export_dialog() -> Result<Option<PathBuf>, DesktopError> {
    use windows::Win32::UI::Controls::Dialogs::{
        COMMON_DLG_ERRORS, CommDlgExtendedError, GetSaveFileNameW, OFN_NOCHANGEDIR,
        OFN_OVERWRITEPROMPT, OFN_PATHMUSTEXIST, OPENFILENAMEW,
    };
    use windows::core::{PCWSTR, PWSTR, w};

    let filter: Vec<u16> = "CozyDesk 备份文件 (*.json)\0*.json\0\0"
        .encode_utf16()
        .collect();
    let title: Vec<u16> = "导出 CozyDesk 数据备份\0".encode_utf16().collect();
    let mut file_buf = vec![0u16; 4096];
    let default_name: Vec<u16> = "cozydesk-backup.json\0".encode_utf16().collect();
    let copy_len = default_name.len().min(file_buf.len());
    file_buf[..copy_len].copy_from_slice(&default_name[..copy_len]);

    let mut ofn = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        lpstrFilter: PCWSTR(filter.as_ptr()),
        nFilterIndex: 1,
        lpstrFile: PWSTR(file_buf.as_mut_ptr()),
        nMaxFile: file_buf.len() as u32,
        lpstrTitle: PCWSTR(title.as_ptr()),
        lpstrDefExt: w!("json"),
        Flags: OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR,
        ..Default::default()
    };

    // SAFETY: All UTF-16 buffers outlive the synchronous `GetSaveFileNameW` call.
    let accepted = unsafe { GetSaveFileNameW(&raw mut ofn) }.as_bool();
    if accepted {
        let len = file_buf
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(file_buf.len());
        if len == 0 {
            return Ok(None);
        }
        return Ok(Some(PathBuf::from(String::from_utf16_lossy(
            &file_buf[..len],
        ))));
    }

    // SAFETY: Queries thread-local status of the preceding common dialog call.
    let err_code = unsafe { CommDlgExtendedError() };
    if err_code == COMMON_DLG_ERRORS(0) {
        Ok(None)
    } else {
        Err(DesktopError::Storage {
            operation: "GetSaveFileNameW",
            detail: format!("导出对话框返回错误码: {:#x}", err_code.0),
        })
    }
}

#[cfg(not(windows))]
pub fn pick_backup_export_dialog() -> Result<Option<PathBuf>, DesktopError> {
    Err(DesktopError::Storage {
        operation: "pick_backup_export_dialog",
        detail: "当前平台暂不支持原生保存对话框".to_owned(),
    })
}

#[cfg(windows)]
pub fn pick_backup_import_dialog() -> Result<Option<PathBuf>, DesktopError> {
    use windows::Win32::UI::Controls::Dialogs::{
        COMMON_DLG_ERRORS, CommDlgExtendedError, GetOpenFileNameW, OFN_FILEMUSTEXIST,
        OFN_NOCHANGEDIR, OFN_PATHMUSTEXIST, OPENFILENAMEW,
    };
    use windows::core::{PCWSTR, PWSTR};

    let filter: Vec<u16> = "CozyDesk 备份文件 (*.json)\0*.json\0\0"
        .encode_utf16()
        .collect();
    let title: Vec<u16> = "选择 CozyDesk 备份 JSON 文件\0".encode_utf16().collect();
    let mut file_buf = vec![0u16; 4096];

    let mut ofn = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        lpstrFilter: PCWSTR(filter.as_ptr()),
        nFilterIndex: 1,
        lpstrFile: PWSTR(file_buf.as_mut_ptr()),
        nMaxFile: file_buf.len() as u32,
        lpstrTitle: PCWSTR(title.as_ptr()),
        Flags: OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR,
        ..Default::default()
    };

    // SAFETY: All UTF-16 buffers outlive the synchronous `GetOpenFileNameW` call.
    let accepted = unsafe { GetOpenFileNameW(&raw mut ofn) }.as_bool();
    if accepted {
        let len = file_buf
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(file_buf.len());
        if len == 0 {
            return Ok(None);
        }
        return Ok(Some(PathBuf::from(String::from_utf16_lossy(
            &file_buf[..len],
        ))));
    }

    // SAFETY: Queries thread-local status of the preceding common dialog call.
    let err_code = unsafe { CommDlgExtendedError() };
    if err_code == COMMON_DLG_ERRORS(0) {
        Ok(None)
    } else {
        Err(DesktopError::Storage {
            operation: "GetOpenFileNameW",
            detail: format!("导入对话框返回错误码: {:#x}", err_code.0),
        })
    }
}

#[cfg(not(windows))]
pub fn pick_backup_import_dialog() -> Result<Option<PathBuf>, DesktopError> {
    Err(DesktopError::Storage {
        operation: "pick_backup_import_dialog",
        detail: "当前平台暂不支持原生打开对话框".to_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "cozydesk_storage_test_{label}_{}_{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn load_missing_store_returns_none() {
        let dir = unique_temp_dir("missing");
        let path = dir.join("store.json");
        assert_eq!(load_store_from_path(&path).unwrap(), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_and_reload_round_trip() {
        let dir = unique_temp_dir("roundtrip");
        let path = dir.join("nested").join("store.json");
        let payload = json!({
            "version": 1,
            "plans": [{ "id": "p1", "title": "手账整理", "color": "pink", "stars": 3.5 }]
        });

        save_store_to_path(&path, &payload).unwrap();
        assert!(!path.with_extension("json.tmp").exists());
        let loaded = load_store_from_path(&path).unwrap();
        assert_eq!(loaded, Some(payload));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_overwrites_existing_store_atomically() {
        let dir = unique_temp_dir("overwrite");
        let path = dir.join("store.json");
        save_store_to_path(&path, &json!({ "count": 1 })).unwrap();
        save_store_to_path(&path, &json!({ "count": 2, "note": "updated" })).unwrap();

        let loaded = load_store_from_path(&path).unwrap().unwrap();
        assert_eq!(loaded["count"], 2);
        assert_eq!(loaded["note"], "updated");

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn save_rejects_non_object_payload() {
        let dir = unique_temp_dir("nonobject");
        let path = dir.join("store.json");
        let err = save_store_to_path(&path, &json!(["not", "an", "object"])).unwrap_err();
        assert!(matches!(err, DesktopError::Storage { .. }));
        assert!(!path.exists());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn corrupted_store_is_backed_up_and_returns_none() {
        let dir = unique_temp_dir("corrupt");
        let path = dir.join("store.json");
        fs::write(&path, "{ invalid json").unwrap();

        let loaded = load_store_from_path(&path).unwrap();
        assert_eq!(loaded, None);
        assert!(!path.exists());

        let has_backup = fs::read_dir(&dir).unwrap().any(|entry| {
            entry
                .unwrap()
                .file_name()
                .to_string_lossy()
                .starts_with("store.json.corrupt.")
        });
        assert!(has_backup);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn backup_export_and_import_round_trip() {
        let dir = unique_temp_dir("backup_rt");
        let path = dir.join("cozydesk-backup.json");
        let payload = json!({ "version": 1, "countdowns": [{ "title": "放假" }] });

        save_store_to_path(&path, &payload).unwrap();
        let imported = load_backup_from_path(&path).unwrap();
        assert_eq!(imported, payload);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn backup_import_rejects_invalid_json_without_mutating_source() {
        let dir = unique_temp_dir("backup_bad");
        let path = dir.join("broken.json");
        fs::write(&path, "{broken").unwrap();

        let err = load_backup_from_path(&path).unwrap_err();
        assert!(matches!(err, DesktopError::Storage { .. }));
        // Ensure user's original file was left untouched.
        assert!(path.exists());

        let _ = fs::remove_dir_all(&dir);
    }
}
