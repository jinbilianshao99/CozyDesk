use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Manager};

use crate::error::DesktopError;
use crate::win_desktop;

const APP_DIR_NAME: &str = "CozyDesk";
const WALLPAPERS_DIR_NAME: &str = "wallpapers";
const MAX_IMAGE_BYTES: u64 = 30 * 1024 * 1024; // 30 MiB
const MAX_VIDEO_BYTES: u64 = 200 * 1024 * 1024; // 200 MiB

/// Metadata describing an imported wallpaper stored inside CozyDesk's managed directory.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedWallpaper {
    pub path: String,
    pub file_name: String,
    pub kind: String,
    pub can_sync_system: bool,
}

/// Metadata describing a built-in wallpaper scanned from the `data/` directory.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct BuiltinWallpaper {
    pub id: String,
    pub name: String,
    pub path: String,
    #[serde(rename = "type")]
    pub wallpaper_type: String,
    pub file_name: String,
    pub can_sync_system: bool,
}

/// Resolves the built-in `data/` directory across dev and packaged builds.
pub fn resolve_builtin_wallpapers_dir(app: &AppHandle) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if cfg!(debug_assertions) {
        if let Some(root) = Path::new(env!("CARGO_MANIFEST_DIR")).parent() {
            candidates.push(root.join("data"));
        }
        if let Ok(cwd) = std::env::current_dir() {
            candidates.push(cwd.join("data"));
        }
        if let Ok(res_dir) = app.path().resource_dir() {
            candidates.push(res_dir.join("data"));
            candidates.push(res_dir.join("_up_").join("data"));
        }
    } else {
        if let Ok(res_dir) = app.path().resource_dir() {
            candidates.push(res_dir.join("data"));
            candidates.push(res_dir.join("_up_").join("data"));
        }
        if let Ok(exe_path) = std::env::current_exe()
            && let Some(exe_dir) = exe_path.parent()
        {
            candidates.push(exe_dir.join("data"));
        }
        if let Ok(cwd) = std::env::current_dir() {
            candidates.push(cwd.join("data"));
        }
    }

    candidates.into_iter().find(|dir| dir.is_dir())
}

/// Authorizes the resolved built-in `data/` directory in Tauri's asset protocol scope.
pub fn authorize_builtin_wallpapers_scope(app: &AppHandle) -> Option<PathBuf> {
    let dir = resolve_builtin_wallpapers_dir(app)?;
    if let Err(err) = app.asset_protocol_scope().allow_directory(&dir, false) {
        tracing::warn!(
            dir = %dir.display(),
            %err,
            "failed to authorize built-in wallpaper directory in asset protocol scope"
        );
    } else {
        tracing::info!(
            dir = %dir.display(),
            "authorized built-in wallpaper directory in asset protocol scope"
        );
    }
    Some(dir)
}

fn classify_builtin_extension(ext: &str) -> Option<&'static str> {
    match ext.to_ascii_lowercase().as_str() {
        "png" | "jpg" | "jpeg" | "webp" => Some("static"),
        "mp4" | "webm" => Some("video"),
        _ => None,
    }
}

/// Scans direct media files inside `dir` and returns them sorted deterministically.
pub fn scan_builtin_wallpapers_in_dir(dir: &Path) -> Result<Vec<BuiltinWallpaper>, DesktopError> {
    if !dir.is_dir() {
        return Ok(Vec::new());
    }

    let entries = fs::read_dir(dir).map_err(|err| DesktopError::Wallpaper {
        operation: "read_builtin_dir",
        detail: err.to_string(),
    })?;

    let mut items = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|err| DesktopError::Wallpaper {
            operation: "read_builtin_entry",
            detail: err.to_string(),
        })?;
        let entry_path = entry.path();
        let is_file = match entry.file_type() {
            Ok(ft) if ft.is_symlink() => entry_path.is_file(),
            Ok(ft) => ft.is_file(),
            Err(_) => entry_path.is_file(),
        };
        if !is_file {
            continue;
        }

        let Some(file_name) = entry_path.file_name().and_then(|s| s.to_str()) else {
            continue;
        };
        if file_name.starts_with('.') {
            continue;
        }

        let Some(ext) = entry_path.extension().and_then(|s| s.to_str()) else {
            continue;
        };
        let Some(wallpaper_type) = classify_builtin_extension(ext) else {
            continue;
        };

        let resolved = fs::canonicalize(&entry_path).unwrap_or(entry_path.clone());
        let resolved_str = resolved.to_string_lossy();
        let cleaned_path = win_desktop::strip_verbatim_prefix(&resolved_str).to_owned();
        let name = entry_path
            .file_stem()
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(file_name)
            .to_owned();

        items.push(BuiltinWallpaper {
            id: format!("builtin:{file_name}"),
            name,
            path: cleaned_path,
            wallpaper_type: wallpaper_type.to_owned(),
            file_name: file_name.to_owned(),
            can_sync_system: win_desktop::is_supported_system_wallpaper_ext(ext),
        });
    }

    items.sort_by_cached_key(|item| {
        (
            item.name.to_lowercase(),
            item.wallpaper_type.clone(),
            item.file_name.to_lowercase(),
        )
    });

    Ok(items)
}

/// Authorizes the built-in `data/` directory and returns all scanned wallpapers.
pub fn list_builtin_wallpapers(app: &AppHandle) -> Result<Vec<BuiltinWallpaper>, DesktopError> {
    let Some(dir) = authorize_builtin_wallpapers_scope(app) else {
        tracing::warn!("built-in wallpaper data/ directory not found");
        return Ok(Vec::new());
    };
    scan_builtin_wallpapers_in_dir(&dir)
}

/// Resolves `%APPDATA%\CozyDesk\wallpapers`, falling back to `app_data_dir()/wallpapers`.
pub fn resolve_wallpapers_dir(app: &AppHandle) -> Result<PathBuf, DesktopError> {
    if let Some(appdata) = std::env::var_os("APPDATA")
        && !appdata.is_empty()
    {
        return Ok(PathBuf::from(appdata)
            .join(APP_DIR_NAME)
            .join(WALLPAPERS_DIR_NAME));
    }

    let fallback = app
        .path()
        .app_data_dir()
        .map_err(|err| DesktopError::Wallpaper {
            operation: "resolve_wallpapers_dir",
            detail: err.to_string(),
        })?;
    Ok(fallback.join(WALLPAPERS_DIR_NAME))
}

fn sanitize_stem(stem: &str) -> String {
    let cleaned: String = stem
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('_');
    if trimmed.is_empty() {
        "wallpaper".to_owned()
    } else {
        trimmed.chars().take(48).collect()
    }
}

fn classify_extension(ext: &str) -> Option<(&'static str, u64)> {
    match ext.to_ascii_lowercase().as_str() {
        "png" | "jpg" | "jpeg" | "webp" => Some(("image", MAX_IMAGE_BYTES)),
        "mp4" | "webm" => Some(("video", MAX_VIDEO_BYTES)),
        _ => None,
    }
}

/// Copies a user-selected wallpaper file into CozyDesk's managed directory after
/// validating its extension and size.
pub fn import_wallpaper_from_path(
    source: &Path,
    dest_dir: &Path,
) -> Result<ImportedWallpaper, DesktopError> {
    let ext = source
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .ok_or_else(|| DesktopError::Wallpaper {
            operation: "validate_ext",
            detail: "文件缺少扩展名".to_owned(),
        })?;

    let (kind, max_bytes) = classify_extension(&ext).ok_or_else(|| DesktopError::Wallpaper {
        operation: "validate_ext",
        detail: format!("不支持的壁纸格式: .{ext}（仅支持 PNG/JPG/WebP/MP4/WebM）"),
    })?;

    let meta = fs::metadata(source).map_err(|err| DesktopError::Wallpaper {
        operation: "metadata",
        detail: err.to_string(),
    })?;
    if !meta.is_file() {
        return Err(DesktopError::Wallpaper {
            operation: "validate_file",
            detail: "所选路径不是有效文件".to_owned(),
        });
    }
    if meta.len() > max_bytes {
        return Err(DesktopError::Wallpaper {
            operation: "size_check",
            detail: format!(
                "文件过大（{} MB，上限 {} MB）",
                meta.len() / (1024 * 1024),
                max_bytes / (1024 * 1024)
            ),
        });
    }

    fs::create_dir_all(dest_dir).map_err(|err| DesktopError::Wallpaper {
        operation: "create_dir_all",
        detail: err.to_string(),
    })?;

    let original_stem = source
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("wallpaper");
    let display_name = source
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("wallpaper")
        .to_owned();
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let safe_file_name = format!("{ts}_{}.{}", sanitize_stem(original_stem), ext);
    let target = dest_dir.join(&safe_file_name);

    fs::copy(source, &target).map_err(|err| DesktopError::Wallpaper {
        operation: "copy",
        detail: err.to_string(),
    })?;

    let can_sync_system = win_desktop::is_supported_system_wallpaper_ext(&ext);

    Ok(ImportedWallpaper {
        path: target.to_string_lossy().into_owned(),
        file_name: display_name,
        kind: kind.to_owned(),
        can_sync_system,
    })
}

/// Validates that `path` points to an existing file strictly inside one of `allowed_dirs`.
pub fn validate_allowed_wallpaper_path(
    path: &Path,
    allowed_dirs: &[PathBuf],
) -> Result<PathBuf, DesktopError> {
    let canonical_file = fs::canonicalize(path).map_err(|err| DesktopError::Wallpaper {
        operation: "canonicalize_file",
        detail: err.to_string(),
    })?;

    if !canonical_file.is_file() {
        return Err(DesktopError::Wallpaper {
            operation: "security_check",
            detail: "壁纸路径不是有效文件".to_owned(),
        });
    }

    let allowed = allowed_dirs.iter().any(|dir| {
        fs::canonicalize(dir)
            .map(|canonical_dir| canonical_file.starts_with(&canonical_dir))
            .unwrap_or(false)
    });

    if !allowed {
        return Err(DesktopError::Wallpaper {
            operation: "security_check",
            detail: "只允许同步 CozyDesk 内置或已导入的壁纸文件".to_owned(),
        });
    }

    Ok(canonical_file)
}

/// Validates that `path` points to an existing file strictly inside `managed_dir`.
#[cfg_attr(not(test), allow(dead_code))]
pub fn validate_managed_wallpaper_path(
    path: &Path,
    managed_dir: &Path,
) -> Result<PathBuf, DesktopError> {
    validate_allowed_wallpaper_path(path, &[managed_dir.to_path_buf()])
}

#[cfg(windows)]
pub fn pick_wallpaper_file_dialog() -> Result<Option<PathBuf>, DesktopError> {
    use windows::Win32::UI::Controls::Dialogs::{
        COMMON_DLG_ERRORS, CommDlgExtendedError, GetOpenFileNameW, OFN_FILEMUSTEXIST,
        OFN_NOCHANGEDIR, OFN_PATHMUSTEXIST, OPENFILENAMEW,
    };
    use windows::core::{PCWSTR, PWSTR};

    // Double-null-terminated UTF-16 filter list required by `GetOpenFileNameW`.
    let filter_str = "壁纸媒体 (*.png;*.jpg;*.jpeg;*.webp;*.mp4;*.webm)\0*.png;*.jpg;*.jpeg;*.webp;*.mp4;*.webm\0图片 (*.png;*.jpg;*.jpeg;*.webp)\0*.png;*.jpg;*.jpeg;*.webp\0视频 (*.mp4;*.webm)\0*.mp4;*.webm\0\0";
    let filter: Vec<u16> = filter_str.encode_utf16().collect();
    let title: Vec<u16> = "选择 CozyDesk 壁纸图片或视频\0".encode_utf16().collect();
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

    // SAFETY: `filter`, `title`, and `file_buf` remain alive and valid for the
    // synchronous duration of `GetOpenFileNameW`.
    let accepted = unsafe { GetOpenFileNameW(&raw mut ofn) }.as_bool();
    if accepted {
        let len = file_buf
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(file_buf.len());
        if len == 0 {
            return Ok(None);
        }
        let selected = String::from_utf16_lossy(&file_buf[..len]);
        return Ok(Some(PathBuf::from(selected)));
    }

    // SAFETY: Queries thread-local status of the preceding `GetOpenFileNameW` call.
    let err_code = unsafe { CommDlgExtendedError() };
    if err_code == COMMON_DLG_ERRORS(0) {
        Ok(None)
    } else {
        Err(DesktopError::Wallpaper {
            operation: "GetOpenFileNameW",
            detail: format!("对话窗口返回错误码: {:#x}", err_code.0),
        })
    }
}

#[cfg(not(windows))]
pub fn pick_wallpaper_file_dialog() -> Result<Option<PathBuf>, DesktopError> {
    Err(DesktopError::Wallpaper {
        operation: "pick_wallpaper_file_dialog",
        detail: "当前平台暂不支持原生文件选择器".to_owned(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "cozydesk_wallpaper_test_{label}_{}_{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn import_image_copies_and_sets_sync_flag() {
        let root = temp_dir("image");
        let src = root.join("warm winter.png");
        let managed = root.join("managed");
        fs::write(&src, b"fake-png-bytes").unwrap();

        let imported = import_wallpaper_from_path(&src, &managed).unwrap();
        assert_eq!(imported.kind, "image");
        assert!(imported.can_sync_system);
        assert_eq!(imported.file_name, "warm winter.png");
        assert!(Path::new(&imported.path).exists());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn import_video_disables_system_sync_flag() {
        let root = temp_dir("video");
        let src = root.join("snow.mp4");
        let managed = root.join("managed");
        fs::write(&src, b"fake-mp4-bytes").unwrap();

        let imported = import_wallpaper_from_path(&src, &managed).unwrap();
        assert_eq!(imported.kind, "video");
        assert!(!imported.can_sync_system);

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn import_rejects_disallowed_extension() {
        let root = temp_dir("reject");
        let src = root.join("script.exe");
        let managed = root.join("managed");
        fs::write(&src, b"nope").unwrap();

        let err = import_wallpaper_from_path(&src, &managed).unwrap_err();
        assert!(matches!(err, DesktopError::Wallpaper { .. }));

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn validate_managed_path_rejects_escape() {
        let root = temp_dir("escape");
        let managed = root.join("managed");
        fs::create_dir_all(&managed).unwrap();
        let outside = root.join("outside.png");
        fs::write(&outside, b"outside").unwrap();

        let err = validate_managed_wallpaper_path(&outside, &managed).unwrap_err();
        assert!(matches!(err, DesktopError::Wallpaper { .. }));

        let inside = managed.join("inside.png");
        fs::write(&inside, b"inside").unwrap();
        assert!(validate_managed_wallpaper_path(&inside, &managed).is_ok());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn scan_builtin_wallpapers_classifies_and_sorts_media() {
        let root = temp_dir("builtin_scan");
        fs::write(root.join("beta.jpg"), b"jpg").unwrap();
        fs::write(root.join("beta.mp4"), b"mp4").unwrap();
        fs::write(root.join("alpha.png"), b"png").unwrap();
        fs::write(root.join("gamma.webp"), b"webp").unwrap();
        fs::write(root.join("delta.webm"), b"webm").unwrap();
        fs::write(root.join("notes.txt"), b"txt").unwrap();
        fs::write(root.join(".hidden.png"), b"hidden").unwrap();
        fs::create_dir_all(root.join("subdir")).unwrap();
        fs::write(root.join("subdir").join("nested.png"), b"nested").unwrap();

        let items = scan_builtin_wallpapers_in_dir(&root).unwrap();
        let summary: Vec<(&str, &str, bool)> = items
            .iter()
            .map(|i| {
                (
                    i.file_name.as_str(),
                    i.wallpaper_type.as_str(),
                    i.can_sync_system,
                )
            })
            .collect();
        assert_eq!(
            summary,
            vec![
                ("alpha.png", "static", true),
                ("beta.jpg", "static", true),
                ("beta.mp4", "video", false),
                ("delta.webm", "video", false),
                ("gamma.webp", "static", false),
            ]
        );
        assert_eq!(items[0].id, "builtin:alpha.png");
        assert_eq!(items[0].name, "alpha");

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn scan_builtin_wallpapers_missing_dir_returns_empty() {
        let root = temp_dir("builtin_missing");
        let missing = root.join("nonexistent");
        let items = scan_builtin_wallpapers_in_dir(&missing).unwrap();
        assert!(items.is_empty());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn validate_allowed_wallpaper_path_accepts_builtin_and_managed_rejects_outside() {
        let root = temp_dir("allowed_dirs");
        let managed = root.join("managed");
        let builtin = root.join("data");
        fs::create_dir_all(&managed).unwrap();
        fs::create_dir_all(&builtin).unwrap();

        let managed_file = managed.join("custom.png");
        let builtin_file = builtin.join("kitty.jpg");
        let outside_file = root.join("outside.png");
        fs::write(&managed_file, b"m").unwrap();
        fs::write(&builtin_file, b"b").unwrap();
        fs::write(&outside_file, b"o").unwrap();

        let allowed = vec![managed.clone(), builtin.clone()];
        assert!(validate_allowed_wallpaper_path(&managed_file, &allowed).is_ok());
        assert!(validate_allowed_wallpaper_path(&builtin_file, &allowed).is_ok());
        assert!(validate_allowed_wallpaper_path(&outside_file, &allowed).is_err());

        let _ = fs::remove_dir_all(&root);
    }
}
