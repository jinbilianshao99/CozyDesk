use std::fs;
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::Value;
use tauri::{AppHandle, Manager};

use crate::{backup, error::DesktopError};

const APP_DIR_NAME: &str = "CozyDesk";
const STORE_FILE_NAME: &str = "store.json";
const MAX_STORE_BYTES: u64 = 10 * 1024 * 1024; // 10 MiB safety guard

pub fn default_store_path() -> Option<PathBuf> {
    std::env::var_os("APPDATA")
        .filter(|dir| !dir.is_empty())
        .map(|dir| PathBuf::from(dir).join(APP_DIR_NAME).join(STORE_FILE_NAME))
}

/// Keep the handle open for the process lifetime. Windows releases the lock
/// even after a crash. A separate file survives atomic journal replacement.
pub fn lock_instance(path: &Path) -> std::io::Result<Option<fs::File>> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let file = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(path.with_file_name("instance.lock"))?;
    match file.try_lock() {
        Ok(()) => Ok(Some(file)),
        Err(fs::TryLockError::WouldBlock) => Ok(None),
        Err(fs::TryLockError::Error(err)) => Err(err),
    }
}

/// Resolves the user journal path, with Tauri's data directory as fallback.
pub fn resolve_store_path(app: &AppHandle) -> Result<PathBuf, DesktopError> {
    if let Some(path) = default_store_path() {
        return Ok(path);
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

#[derive(Default)]
pub struct RecoveryNotice(pub std::sync::Mutex<Option<String>>);

#[cfg(test)]
fn load_store_from_path(path: &Path) -> Result<Option<Value>, DesktopError> {
    read_journal(path, &RecoveryNotice::default())
}

fn read_journal(path: &Path, notice: &RecoveryNotice) -> Result<Option<Value>, DesktopError> {
    // Startup preload and the WebView can request the same journal. Serialize
    // the read too, so a second caller cannot act on stale damaged bytes.
    let mut alert = notice.0.lock().map_err(|_| DesktopError::StateLock)?;
    let Some(raw) = read_json_file(path)? else {
        return Ok(None);
    };

    let reason = match serde_json::from_str::<Value>(&raw) {
        Ok(value) if value.get("version").is_some_and(|v| v.as_u64() != Some(1)) => {
            return Err(DesktopError::Storage {
                operation: "version",
                detail: "无法读取此版本的手账，请检查应用版本。原文件已保留。".into(),
            });
        }
        Ok(value) if value.is_object() => return Ok(Some(value)),
        Ok(_) => "JSON root is not an object".to_owned(),
        Err(err) => err.to_string(),
    };
    let checkpoint = path.with_file_name(backup::LAST_GOOD);
    match backup::read(&checkpoint) {
        Ok(data) => {
            // Preserve the original at its working path until the atomic
            // replacement succeeds, including when the disk is full.
            let copy_path = corrupt_path(path);
            fs::File::create_new(&copy_path)
                .and_then(|mut file| file.write_all(raw.as_bytes()))
                .map_err(|err| DesktopError::Storage {
                    operation: "backup_corrupt",
                    detail: err.to_string(),
                })?;
            if let Err(error) = save_store_to_path(path, &data) {
                // On Windows another handle may temporarily prevent replacement.
                // Only roll back our own copy if the original is still intact.
                if read_json_file(path).is_ok_and(|current| current.as_ref() == Some(&raw))
                    && let Err(err) = fs::remove_file(&copy_path)
                {
                    tracing::warn!(%err, "could not remove redundant recovery copy");
                }
                return Err(error);
            }
            *alert = Some("原手账损坏，已保留原文件并恢复上次正常退出时的内容，请核对。".into());
            Ok(Some(data))
        }
        Err(err) => {
            backup_corrupt_store(path, &reason)?;
            tracing::warn!(%err, "no usable checkpoint for damaged journal");
            *alert = Some(
                "原手账损坏，已保留 .bak 副本。未找到可用的退出快照，请从设置导入备份。".into(),
            );
            Ok(None)
        }
    }
}

fn read_json_file(path: &Path) -> Result<Option<String>, DesktopError> {
    let file = match fs::File::open(path) {
        Ok(file) => file,
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(None),
        Err(err) => {
            return Err(DesktopError::Storage {
                operation: "open",
                detail: err.to_string(),
            });
        }
    };
    let metadata = file.metadata().map_err(|err| DesktopError::Storage {
        operation: "metadata",
        detail: err.to_string(),
    })?;
    if !metadata.is_file() {
        return Err(DesktopError::Storage {
            operation: "validate",
            detail: "路径不是普通文件".to_owned(),
        });
    }
    let too_large = || DesktopError::Storage {
        operation: "size_check",
        detail: format!("文件超过大小限制 ({MAX_STORE_BYTES} bytes)"),
    };
    if metadata.len() > MAX_STORE_BYTES {
        return Err(too_large());
    }
    // A concurrent writer could grow the file after the metadata check.
    let mut raw = String::with_capacity(metadata.len() as usize);
    file.take(MAX_STORE_BYTES + 1)
        .read_to_string(&mut raw)
        .map_err(|err| DesktopError::Storage {
            operation: "read",
            detail: err.to_string(),
        })?;
    if raw.len() as u64 > MAX_STORE_BYTES {
        return Err(too_large());
    }
    Ok(Some(raw))
}

/// Atomically persists a JSON object to `path` via a unique sibling file.
pub fn save_store_to_path(path: &Path, data: &Value) -> Result<(), DesktopError> {
    if !data.is_object() {
        return Err(DesktopError::Storage {
            operation: "validate",
            detail: "store payload must be a JSON object".to_owned(),
        });
    }

    let bytes = serde_json::to_vec(data).map_err(|err| DesktopError::Storage {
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

    // Never truncate an existing sibling file, even during concurrent exports.
    let tmp_path = path.with_extension(format!(
        "json.{}.{}.tmp",
        std::process::id(),
        timestamp_ns()
    ));
    let mut file = fs::File::create_new(&tmp_path).map_err(|err| DesktopError::Storage {
        operation: "create_tmp",
        detail: err.to_string(),
    })?;
    let write = file.write_all(&bytes);
    drop(file);
    if let Err(err) = write.and_then(|_| fs::rename(&tmp_path, path)) {
        if let Err(cleanup) = fs::remove_file(&tmp_path) {
            tracing::warn!(%cleanup, "failed to clean up temporary store");
        }
        return Err(DesktopError::Storage {
            operation: "write_or_rename",
            detail: err.to_string(),
        });
    }

    Ok(())
}

fn timestamp_ns() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0)
}

fn corrupt_path(path: &Path) -> PathBuf {
    let timestamp = timestamp_ns();
    let backup_name = format!("{STORE_FILE_NAME}.corrupt.{timestamp}.bak");
    path.with_file_name(backup_name)
}

fn backup_corrupt_store(path: &Path, reason: &str) -> Result<(), DesktopError> {
    let backup_path = corrupt_path(path);
    fs::rename(path, &backup_path).map_err(|err| DesktopError::Storage {
        operation: "backup_corrupt",
        detail: err.to_string(),
    })?;
    tracing::warn!(reason, backup = %backup_path.display(), "backed up corrupted store.json and starting fresh");
    Ok(())
}

/// Loads `%APPDATA%\CozyDesk\store.json` for the running Tauri application.
pub fn load_store(app: &AppHandle) -> Result<Option<Value>, DesktopError> {
    let path = resolve_store_path(app)?;
    let data = read_journal(&path, &app.state::<RecoveryNotice>())?;
    tracing::info!(path = %path.display(), found = data.is_some(), "loaded store.json");
    Ok(data)
}

/// Strictly loads and validates a user-chosen JSON backup file without mutating
/// or deleting the source file when invalid.
pub fn load_backup_from_path(path: &Path) -> Result<Value, DesktopError> {
    let raw = read_json_file(path)?.ok_or_else(|| DesktopError::Storage {
        operation: "validate_backup",
        detail: "备份文件不存在".to_owned(),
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

#[cfg(windows)]
pub fn pick_backup_folder_dialog() -> Result<Option<PathBuf>, DesktopError> {
    use windows::Win32::System::Com::CoTaskMemFree;
    use windows::Win32::UI::Shell::{
        BIF_NEWDIALOGSTYLE, BIF_RETURNONLYFSDIRS, BROWSEINFOW, SHBrowseForFolderW,
        SHGetPathFromIDListW,
    };
    use windows::core::PCWSTR;

    let title: Vec<u16> = "选择 CozyDesk 自动备份文件夹（例如 OneDrive 同步目录）\0"
        .encode_utf16()
        .collect();
    let bi = BROWSEINFOW {
        lpszTitle: PCWSTR(title.as_ptr()),
        ulFlags: BIF_RETURNONLYFSDIRS | BIF_NEWDIALOGSTYLE,
        ..Default::default()
    };

    // SAFETY: `title` stays alive during the synchronous `SHBrowseForFolderW` call;
    // returned non-null PIDL is freed with `CoTaskMemFree`.
    let pidl = unsafe { SHBrowseForFolderW(&raw const bi) };
    if pidl.is_null() {
        return Ok(None);
    }

    let mut path_buf = [0u16; 260];
    // SAFETY: `pidl` is a valid ITEMIDLIST returned by `SHBrowseForFolderW`.
    let ok = unsafe { SHGetPathFromIDListW(pidl, &mut path_buf) }.as_bool();
    // SAFETY: `pidl` was allocated by the shell allocator and is freed once here.
    unsafe { CoTaskMemFree(Some(pidl.cast())) };

    if !ok {
        return Ok(None);
    }
    let len = path_buf
        .iter()
        .position(|&c| c == 0)
        .unwrap_or(path_buf.len());
    if len == 0 {
        return Ok(None);
    }
    Ok(Some(PathBuf::from(String::from_utf16_lossy(
        &path_buf[..len],
    ))))
}

#[cfg(not(windows))]
pub fn pick_backup_folder_dialog() -> Result<Option<PathBuf>, DesktopError> {
    Err(DesktopError::Storage {
        operation: "pick_backup_folder_dialog",
        detail: "当前平台暂不支持原生文件夹选择器".to_owned(),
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
    #[ignore = "manual release benchmark with real filesystem writes"]
    fn benchmark_store_save() {
        use std::time::Instant;

        let dir = unique_temp_dir("benchmark");
        let path = dir.join("store.json");
        let todos: Vec<_> = (0..10_000)
            .map(|i| {
                json!({
                    "id": format!("todo-{i}"), "text": "整理今日工作笔记",
                    "category": "today", "done": i % 2 == 0, "createdAt": 1_790_000_000_000_u64 + i
                })
            })
            .collect();
        let data = json!({ "version": 1, "todos": todos });
        save_store_to_path(&path, &data).unwrap();
        let mut samples = Vec::new();
        for _ in 0..31 {
            let start = Instant::now();
            save_store_to_path(&path, &data).unwrap();
            samples.push(start.elapsed());
        }
        samples.sort_unstable();
        println!(
            "bytes={}, median={:?}",
            fs::metadata(&path).unwrap().len(),
            samples[15]
        );
        assert_eq!(load_store_from_path(&path).unwrap(), Some(data));
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn compact_save_accepts_legacy_format_and_preserves_siblings() {
        let dir = unique_temp_dir("legacy");
        let path = dir.join("store.json");
        let sibling = path.with_extension("json.tmp");
        fs::write(&sibling, "keep").unwrap();
        let data = json!({"version": 1, "todos": [{"text": "重要\n事项", "done": false}]});
        fs::write(&path, serde_json::to_vec_pretty(&data).unwrap()).unwrap();
        let loaded = load_store_from_path(&path).unwrap().unwrap();
        assert_eq!(loaded, data);
        save_store_to_path(&path, &loaded).unwrap();
        assert_eq!(fs::read(&path).unwrap(), serde_json::to_vec(&data).unwrap());
        assert_eq!(load_backup_from_path(&path).unwrap(), data);
        assert_eq!(fs::read_to_string(sibling).unwrap(), "keep");
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 2);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn oversize_files_are_not_treated_as_empty_or_replaced() {
        let dir = unique_temp_dir("size");
        let path = dir.join("store.json");
        fs::File::create(&path)
            .unwrap()
            .set_len(MAX_STORE_BYTES + 1)
            .unwrap();
        assert!(load_store_from_path(&path).is_err());
        assert!(load_backup_from_path(&path).is_err());
        assert_eq!(fs::metadata(&path).unwrap().len(), MAX_STORE_BYTES + 1);
        let data = json!({"text": "a".repeat(MAX_STORE_BYTES as usize)});
        fs::write(&path, "{}").unwrap();
        assert!(save_store_to_path(&path, &data).is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "{}");
        fs::remove_dir_all(dir).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn failed_corrupt_backup_preserves_original_and_blocks_reset() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = unique_temp_dir("locked");
        let path = dir.join("store.json");
        fs::write(&path, "{broken").unwrap();
        // Allow reading, but deny moving the original to a backup.
        let lock = fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(&path)
            .unwrap();
        assert!(matches!(
            load_store_from_path(&path),
            Err(DesktopError::Storage {
                operation: "backup_corrupt",
                ..
            })
        ));
        drop(lock);
        assert_eq!(fs::read_to_string(path).unwrap(), "{broken");
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn snapshot_recovers_corruption_but_never_resurrects_deleted_data() {
        let dir = unique_temp_dir("recovery");
        let path = dir.join("store.json");
        let data = backup::tests::journal("测试内容");
        save_store_to_path(&path, &data).unwrap();
        backup::checkpoint(&path).unwrap();
        fs::write(&path, "{broken").unwrap();
        let notice = RecoveryNotice::default();
        assert_eq!(read_journal(&path, &notice).unwrap(), Some(data.clone()));
        assert!(notice.0.lock().unwrap().is_some());
        assert_eq!(backup::read(&path).unwrap(), data);
        let broken = fs::read_dir(&dir)
            .unwrap()
            .map(|f| f.unwrap().path())
            .find(|p| p.extension().is_some_and(|e| e == "bak"))
            .unwrap();
        assert_eq!(fs::read_to_string(broken).unwrap(), "{broken");
        fs::remove_file(&path).unwrap();
        assert_eq!(load_store_from_path(&path).unwrap(), None);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    #[cfg(windows)]
    fn retry_after_locked_replacement_keeps_one_corrupt_copy() {
        use std::os::windows::fs::OpenOptionsExt;
        let dir = unique_temp_dir("retry_recovery");
        let path = dir.join("store.json");
        let data = backup::tests::journal("稍后重试");
        save_store_to_path(&dir.join(backup::LAST_GOOD), &data).unwrap();
        fs::write(&path, "{broken").unwrap();
        let lock = fs::OpenOptions::new()
            .read(true)
            .share_mode(1)
            .open(&path)
            .unwrap();
        assert!(load_store_from_path(&path).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "{broken");
        drop(lock);
        assert_eq!(load_store_from_path(&path).unwrap(), Some(data));
        assert_eq!(fs::read_dir(&dir).unwrap().count(), 3);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn simultaneous_loads_restore_a_damaged_journal_only_once() {
        let dir = unique_temp_dir("concurrent_recovery");
        let path = dir.join("store.json");
        let data = backup::tests::journal("并发恢复");
        save_store_to_path(&dir.join(backup::LAST_GOOD), &data).unwrap();
        fs::write(&path, "{broken").unwrap();
        let notice = RecoveryNotice::default();
        let barrier = std::sync::Barrier::new(8);
        std::thread::scope(|scope| {
            for _ in 0..8 {
                scope.spawn(|| {
                    barrier.wait();
                    let loaded = read_journal(&path, &notice).unwrap();
                    assert_eq!(loaded.as_ref(), Some(&data));
                });
            }
        });
        let copies = fs::read_dir(&dir)
            .unwrap()
            .filter(|entry| {
                entry
                    .as_ref()
                    .unwrap()
                    .path()
                    .extension()
                    .is_some_and(|e| e == "bak")
            })
            .count();
        assert_eq!(copies, 1);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn single_instance_lock_spans_processes_and_releases_on_exit() {
        const KEY: &str = "COZYDESK_TEST_LOCK_DIR";
        if let Some(dir) = std::env::var_os(KEY) {
            let path = PathBuf::from(dir).join("store.json");
            assert!(lock_instance(&path).unwrap().is_none());
            return;
        }
        let dir = unique_temp_dir("instance");
        let path = dir.join("store.json");
        let first = lock_instance(&path).unwrap().unwrap();
        save_store_to_path(&path, &json!({})).unwrap();
        let status = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "storage::tests::single_instance_lock_spans_processes_and_releases_on_exit",
            ])
            .env(KEY, &dir)
            .status()
            .unwrap();
        assert!(status.success());
        drop(first);
        assert!(lock_instance(&path).unwrap().is_some());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn import_can_be_undone_and_failed_recovery_point_blocks_replacement() {
        let dir = unique_temp_dir("restore");
        let path = dir.join("store.json");
        let undo = dir.join(backup::BEFORE_IMPORT);
        let old = backup::tests::journal("old");
        let new = backup::tests::journal("new");
        save_store_to_path(&path, &old).unwrap();
        assert!(backup::restore(&path, &json!({"version":1})).is_err());
        assert!(!undo.exists());
        fs::create_dir(&undo).unwrap();
        assert!(backup::restore(&path, &new).is_err());
        assert_eq!(backup::read(&path).unwrap(), old);
        fs::remove_dir(&undo).unwrap();
        backup::restore(&path, &new).unwrap();
        assert_eq!(backup::read(&path).unwrap(), new);
        assert_eq!(backup::read(&undo).unwrap(), old);
        backup::restore(&path, &backup::read(&undo).unwrap()).unwrap();
        assert_eq!(backup::read(&path).unwrap(), old);
        assert_eq!(backup::read(&undo).unwrap(), new);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn load_missing_store_returns_none() {
        let dir = unique_temp_dir("missing");
        let path = dir.join("store.json");
        assert_eq!(load_store_from_path(&path).unwrap(), None);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn newer_journal_is_never_replaced_by_an_old_snapshot() {
        let dir = unique_temp_dir("future");
        let path = dir.join("store.json");
        let data = json!({"version": 2});
        save_store_to_path(&path, &data).unwrap();
        save_store_to_path(&dir.join(backup::LAST_GOOD), &json!({"version":1})).unwrap();
        assert!(load_store_from_path(&path).is_err());
        assert_eq!(
            serde_json::from_slice::<Value>(&fs::read(path).unwrap()).unwrap(),
            data
        );
        fs::remove_dir_all(dir).unwrap();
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
