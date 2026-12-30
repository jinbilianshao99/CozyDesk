use std::fs::{self, File};
use std::io::{BufWriter, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use reqwest::Client;
use semver::Version;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager};
use url::Url;

use crate::error::DesktopError;
use crate::state::{AppState, WALLPAPER_WINDOW_LABEL};
use crate::win_desktop;

pub const GITHUB_OWNER: &str = "jinbilianshao99";
pub const GITHUB_REPO: &str = "CozyDesk";
pub const LATEST_MANIFEST_URL: &str =
    "https://github.com/jinbilianshao99/CozyDesk/releases/latest/download/latest.json";
pub const GITHUB_API_LATEST_URL: &str =
    "https://api.github.com/repos/jinbilianshao99/CozyDesk/releases/latest";
pub const GITHUB_RELEASES_PAGE_URL: &str = "https://github.com/jinbilianshao99/CozyDesk/releases";
pub const EVENT_UPDATE_DOWNLOAD_PROGRESS: &str = "update-download-progress";

const MAX_INSTALLER_BYTES: u64 = 250 * 1024 * 1024; // 250 MiB safety cap
const UPDATE_DIR_NAME: &str = "CozyDesk-Update";
const PROGRESS_EMIT_INTERVAL: Duration = Duration::from_millis(120);

/// Result of checking GitHub Releases for a newer CozyDesk version.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_title: String,
    pub release_notes: String,
    pub published_at: Option<String>,
    pub release_url: String,
    pub asset_name: Option<String>,
    pub asset_url: Option<String>,
    pub asset_size: Option<u64>,
    pub asset_sha256: Option<String>,
    pub source: String,
}

/// Real-time download progress event payload emitted while fetching an installer.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDownloadProgress {
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub percent: Option<u8>,
    pub speed_bytes_per_sec: u64,
    pub status: String,
}

/// Summary returned after an update installer has been downloaded and verified.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadedUpdateInfo {
    pub version: String,
    pub file_name: String,
    pub file_path: String,
    pub size: u64,
    pub sha256: String,
    pub verified: bool,
}

/// Verified installer path retained inside `AppState` so install commands only
/// execute artifacts downloaded and verified by this process.
#[derive(Debug, Clone)]
pub struct VerifiedUpdateInstaller {
    #[cfg_attr(not(windows), allow(dead_code))]
    pub path: PathBuf,
    #[cfg_attr(not(windows), allow(dead_code))]
    pub version: String,
    #[cfg_attr(not(windows), allow(dead_code))]
    pub sha256: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LatestManifest {
    version: String,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    notes: Option<String>,
    #[serde(default)]
    pub_date: Option<String>,
    #[serde(default)]
    release_url: Option<String>,
    #[serde(default)]
    installer: Option<ManifestAsset>,
    #[serde(default)]
    msi: Option<ManifestAsset>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestAsset {
    name: String,
    url: String,
    #[serde(default)]
    size: Option<u64>,
    #[serde(default)]
    sha256: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GitHubReleaseApi {
    tag_name: String,
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    body: Option<String>,
    #[serde(default)]
    published_at: Option<String>,
    #[serde(default)]
    html_url: Option<String>,
    #[serde(default)]
    assets: Vec<GitHubReleaseAsset>,
}

#[derive(Debug, Deserialize)]
struct GitHubReleaseAsset {
    name: String,
    browser_download_url: String,
    #[serde(default)]
    size: Option<u64>,
    #[serde(default)]
    digest: Option<String>,
}

/// Returns the compile-time Cargo package version (single source of truth).
pub fn current_app_version() -> &'static str {
    env!("CARGO_PKG_VERSION")
}

/// Parses a version string such as `"v0.5.4"` or `"0.5.4"` into a `semver::Version`.
pub fn parse_semver(raw: &str) -> Result<Version, DesktopError> {
    let trimmed = raw.trim().trim_start_matches(['v', 'V']);
    Version::parse(trimmed).map_err(|err| DesktopError::Update {
        operation: "parse_version",
        detail: format!("无法解析版本号 `{raw}`: {err}"),
    })
}

/// Normalizes an optional SHA-256 string (with or without `"sha256:"` prefix).
pub fn normalize_sha256(raw: Option<&str>) -> Option<String> {
    let raw = raw?.trim();
    let hex_part = raw
        .strip_prefix("sha256:")
        .or_else(|| raw.strip_prefix("SHA256:"))
        .unwrap_or(raw)
        .trim();
    if hex_part.len() == 64 && hex_part.bytes().all(|b| b.is_ascii_hexdigit()) {
        Some(hex_part.to_ascii_lowercase())
    } else {
        None
    }
}

/// Validates and normalizes an optional HTTPS GitHub mirror prefix.
pub fn normalize_mirror_prefix(raw: Option<&str>) -> Result<Option<String>, DesktopError> {
    let Some(raw) = raw else {
        return Ok(None);
    };
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    if trimmed.chars().any(char::is_whitespace) {
        return Err(DesktopError::Update {
            operation: "validate_mirror",
            detail: "镜像地址不能包含空格".to_owned(),
        });
    }
    let parsed = Url::parse(trimmed).map_err(|err| DesktopError::Update {
        operation: "validate_mirror",
        detail: format!("镜像地址格式无效: {err}"),
    })?;
    if parsed.scheme() != "https" || parsed.host_str().is_none() {
        return Err(DesktopError::Update {
            operation: "validate_mirror",
            detail: "镜像加速地址必须以 https:// 开头".to_owned(),
        });
    }
    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(DesktopError::Update {
            operation: "validate_mirror",
            detail: "镜像加速前缀不能包含查询参数或锚点".to_owned(),
        });
    }
    let mut normalized = parsed.to_string();
    if !normalized.ends_with('/') {
        normalized.push('/');
    }
    Ok(Some(normalized))
}

/// Applies an optional validated mirror prefix to a GitHub URL.
pub fn apply_mirror_prefix(target_url: &str, mirror_prefix: Option<&str>) -> String {
    match mirror_prefix {
        Some(prefix) if !prefix.is_empty() => format!("{prefix}{target_url}"),
        _ => target_url.to_owned(),
    }
}

/// Validates that an asset download URL belongs to CozyDesk's official GitHub Releases.
pub fn validate_release_asset_url(raw_url: &str) -> Result<Url, DesktopError> {
    let parsed = Url::parse(raw_url.trim()).map_err(|err| DesktopError::Update {
        operation: "validate_asset_url",
        detail: format!("无效的下载地址: {err}"),
    })?;
    if parsed.scheme() != "https" {
        return Err(DesktopError::Update {
            operation: "validate_asset_url",
            detail: "安装包下载地址必须使用 HTTPS".to_owned(),
        });
    }
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    let expected_prefix = format!(
        "/{}/{}/releases/download/",
        GITHUB_OWNER.to_ascii_lowercase(),
        GITHUB_REPO.to_ascii_lowercase()
    );
    let path_lower = parsed.path().to_ascii_lowercase();

    let allowed = (host == "github.com" && path_lower.starts_with(&expected_prefix))
        || host == "objects.githubusercontent.com"
        || host == "release-assets.githubusercontent.com";

    if !allowed {
        return Err(DesktopError::Update {
            operation: "validate_asset_url",
            detail: format!("下载地址不在 CozyDesk 官方 GitHub Releases 域名白名单内: {host}"),
        });
    }
    Ok(parsed)
}

/// Validates that an external URL to be opened in the browser points to CozyDesk on GitHub.
pub fn validate_external_repo_url(raw_url: &str) -> Result<Url, DesktopError> {
    let trimmed = raw_url.trim();
    if trimmed.chars().any(char::is_control) {
        return Err(DesktopError::Update {
            operation: "validate_external_url",
            detail: "链接包含非法控制字符".to_owned(),
        });
    }
    let parsed = Url::parse(trimmed).map_err(|err| DesktopError::Update {
        operation: "validate_external_url",
        detail: format!("无效链接: {err}"),
    })?;
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    let repo_prefix = format!(
        "/{}/{}",
        GITHUB_OWNER.to_ascii_lowercase(),
        GITHUB_REPO.to_ascii_lowercase()
    );
    let path_lower = parsed.path().to_ascii_lowercase();
    let valid_path =
        path_lower == repo_prefix || path_lower.starts_with(&format!("{repo_prefix}/"));

    if parsed.scheme() != "https" || host != "github.com" || !valid_path {
        return Err(DesktopError::Update {
            operation: "validate_external_url",
            detail: "仅允许在浏览器中打开 CozyDesk 官方 GitHub 页面".to_owned(),
        });
    }
    Ok(parsed)
}

/// Validates that an installer filename is safe (single segment, `.exe` or `.msi`).
pub fn validate_installer_file_name(name: &str) -> Result<String, DesktopError> {
    let trimmed = name.trim();
    if trimmed.is_empty()
        || trimmed.len() > 128
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    {
        return Err(DesktopError::Update {
            operation: "validate_filename",
            detail: format!("安装包文件名不安全: {trimmed}"),
        });
    }
    let lower = trimmed.to_ascii_lowercase();
    if !lower.ends_with(".exe") && !lower.ends_with(".msi") {
        return Err(DesktopError::Update {
            operation: "validate_filename",
            detail: "仅支持下载 .exe 或 .msi 安装包".to_owned(),
        });
    }
    Ok(trimmed.to_owned())
}

fn parse_manifest_json(
    raw: &str,
    current_ver: &Version,
) -> Result<UpdateCheckResult, DesktopError> {
    let manifest: LatestManifest =
        serde_json::from_str(raw).map_err(|err| DesktopError::Update {
            operation: "parse_manifest",
            detail: err.to_string(),
        })?;
    let latest_ver = parse_semver(&manifest.version)?;
    let chosen = manifest.installer.or(manifest.msi);

    let (asset_name, asset_url, asset_size, asset_sha256) = match chosen {
        Some(asset) => {
            let safe_name = validate_installer_file_name(&asset.name)?;
            let valid_url = validate_release_asset_url(&asset.url)?;
            (
                Some(safe_name),
                Some(valid_url.to_string()),
                asset.size,
                normalize_sha256(asset.sha256.as_deref()),
            )
        }
        None => (None, None, None, None),
    };

    let release_url = manifest
        .release_url
        .as_deref()
        .and_then(|u| validate_external_repo_url(u).ok())
        .map(|u| u.to_string())
        .unwrap_or_else(|| format!("{GITHUB_RELEASES_PAGE_URL}/tag/v{latest_ver}"));

    Ok(UpdateCheckResult {
        current_version: current_ver.to_string(),
        latest_version: latest_ver.to_string(),
        has_update: latest_ver > *current_ver,
        release_title: manifest
            .title
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("CozyDesk v{latest_ver}")),
        release_notes: manifest.notes.unwrap_or_default().trim().to_owned(),
        published_at: manifest.pub_date,
        release_url,
        asset_name,
        asset_url,
        asset_size,
        asset_sha256,
        source: "manifest".to_owned(),
    })
}

fn select_preferred_api_asset(assets: &[GitHubReleaseAsset]) -> Option<&GitHubReleaseAsset> {
    assets
        .iter()
        .find(|a| a.name.to_ascii_lowercase().ends_with("-setup.exe"))
        .or_else(|| {
            assets
                .iter()
                .find(|a| a.name.to_ascii_lowercase().ends_with(".exe"))
        })
        .or_else(|| {
            assets
                .iter()
                .find(|a| a.name.to_ascii_lowercase().ends_with(".msi"))
        })
}

fn parse_github_api_json(
    raw: &str,
    current_ver: &Version,
) -> Result<UpdateCheckResult, DesktopError> {
    let release: GitHubReleaseApi =
        serde_json::from_str(raw).map_err(|err| DesktopError::Update {
            operation: "parse_github_api",
            detail: err.to_string(),
        })?;
    let latest_ver = parse_semver(&release.tag_name)?;
    let chosen = select_preferred_api_asset(&release.assets);

    let (asset_name, asset_url, asset_size, asset_sha256) = match chosen {
        Some(asset) => {
            let safe_name = validate_installer_file_name(&asset.name)?;
            let valid_url = validate_release_asset_url(&asset.browser_download_url)?;
            (
                Some(safe_name),
                Some(valid_url.to_string()),
                asset.size,
                normalize_sha256(asset.digest.as_deref()),
            )
        }
        None => (None, None, None, None),
    };

    let release_url = release
        .html_url
        .as_deref()
        .and_then(|u| validate_external_repo_url(u).ok())
        .map(|u| u.to_string())
        .unwrap_or_else(|| format!("{GITHUB_RELEASES_PAGE_URL}/tag/v{latest_ver}"));

    Ok(UpdateCheckResult {
        current_version: current_ver.to_string(),
        latest_version: latest_ver.to_string(),
        has_update: latest_ver > *current_ver,
        release_title: release
            .name
            .filter(|s| !s.trim().is_empty())
            .unwrap_or_else(|| format!("CozyDesk v{latest_ver}")),
        release_notes: release.body.unwrap_or_default().trim().to_owned(),
        published_at: release.published_at,
        release_url,
        asset_name,
        asset_url,
        asset_size,
        asset_sha256,
        source: "github-api".to_owned(),
    })
}

fn build_http_client(
    read_timeout: Duration,
    total_timeout: Option<Duration>,
) -> Result<Client, DesktopError> {
    let mut builder = Client::builder()
        .user_agent(format!("CozyDesk/{}", current_app_version()))
        .connect_timeout(Duration::from_secs(12))
        .read_timeout(read_timeout);
    if let Some(total) = total_timeout {
        builder = builder.timeout(total);
    }
    builder.build().map_err(|err| DesktopError::Update {
        operation: "http_client",
        detail: err.to_string(),
    })
}

/// Checks GitHub Releases for a newer version using `latest.json` first (no API rate limit),
/// falling back to the GitHub Releases REST API when `latest.json` is unavailable.
pub async fn check_for_updates(
    mirror_prefix: Option<String>,
) -> Result<UpdateCheckResult, DesktopError> {
    let current_ver = parse_semver(current_app_version())?;
    let mirror = normalize_mirror_prefix(mirror_prefix.as_deref())?;
    let client = build_http_client(Duration::from_secs(15), Some(Duration::from_secs(20)))?;

    let manifest_url = apply_mirror_prefix(LATEST_MANIFEST_URL, mirror.as_deref());
    let last_err = match client
        .get(&manifest_url)
        .header("Accept", "application/json")
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => match resp.text().await {
            Ok(body) => match parse_manifest_json(&body, &current_ver) {
                Ok(result) => return Ok(result),
                Err(err) => {
                    tracing::debug!(%err, "latest.json manifest parse failed, falling back to GitHub API");
                    err.to_string()
                }
            },
            Err(err) => format!("读取 latest.json 失败: {err}"),
        },
        Ok(resp) => {
            tracing::debug!(
                status = %resp.status(),
                "latest.json unavailable, falling back to GitHub Releases API"
            );
            format!("latest.json 返回状态 {}", resp.status())
        }
        Err(err) => {
            tracing::debug!(%err, "latest.json request failed, falling back to GitHub Releases API");
            format!("无法连接 GitHub Releases: {err}")
        }
    };

    let api_resp = client
        .get(GITHUB_API_LATEST_URL)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|err| DesktopError::Update {
            operation: "fetch_release",
            detail: format!("连接 GitHub 失败（{last_err}；API 回退失败：{err}）"),
        })?;

    if !api_resp.status().is_success() {
        let status = api_resp.status();
        let hint = if status.as_u16() == 403 || status.as_u16() == 429 {
            "GitHub API 触发频率限制，请稍后重试或点击「浏览器打开下载页」"
        } else {
            "请检查网络连接，或在下方配置 GitHub 下载加速镜像后重试"
        };
        return Err(DesktopError::Update {
            operation: "fetch_release",
            detail: format!("GitHub 返回 HTTP {status}（{hint}）"),
        });
    }

    let body = api_resp.text().await.map_err(|err| DesktopError::Update {
        operation: "read_api_body",
        detail: err.to_string(),
    })?;
    parse_github_api_json(&body, &current_ver)
}

fn emit_progress(app: &AppHandle, progress: UpdateDownloadProgress) {
    let _ = app.emit(EVENT_UPDATE_DOWNLOAD_PROGRESS, progress);
}

fn resolve_update_dir() -> PathBuf {
    std::env::temp_dir().join(UPDATE_DIR_NAME)
}

/// Streams the installer from GitHub Releases (or user-configured mirror) into a temp directory,
/// emits throttled progress events, verifies optional SHA-256 integrity, and stores the verified
/// installer path inside `AppState`.
pub async fn download_update_installer(
    app: &AppHandle,
    version: String,
    asset_url: String,
    asset_name: String,
    expected_sha256: Option<String>,
    mirror_prefix: Option<String>,
) -> Result<DownloadedUpdateInfo, DesktopError> {
    let _ = parse_semver(&version)?;
    let valid_url = validate_release_asset_url(&asset_url)?;
    let safe_name = validate_installer_file_name(&asset_name)?;
    let expected_hash = match expected_sha256.as_deref() {
        Some(raw) if !raw.trim().is_empty() => Some(normalize_sha256(Some(raw)).ok_or_else(
            || DesktopError::Update {
                operation: "validate_sha256",
                detail: "校验摘要格式无效".to_owned(),
            },
        )?),
        _ => None,
    };
    let mirror = normalize_mirror_prefix(mirror_prefix.as_deref())?;

    let state = app.state::<AppState>();
    let _guard = state.try_begin_update_download()?;
    let cancel_flag = state.update_cancel_flag();

    let download_url = apply_mirror_prefix(valid_url.as_str(), mirror.as_deref());
    let client = build_http_client(Duration::from_secs(30), None)?;

    emit_progress(
        app,
        UpdateDownloadProgress {
            downloaded_bytes: 0,
            total_bytes: None,
            percent: Some(0),
            speed_bytes_per_sec: 0,
            status: "downloading".to_owned(),
        },
    );

    let mut response =
        client
            .get(&download_url)
            .send()
            .await
            .map_err(|err| DesktopError::Update {
                operation: "download_connect",
                detail: format!("无法下载安装包: {err}"),
            })?;

    if !response.status().is_success() {
        return Err(DesktopError::Update {
            operation: "download_status",
            detail: format!("下载安装包失败，服务器返回 HTTP {}", response.status()),
        });
    }

    let total_bytes = response.content_length();
    if let Some(total) = total_bytes
        && total > MAX_INSTALLER_BYTES
    {
        return Err(DesktopError::Update {
            operation: "size_limit",
            detail: format!("安装包体积异常（{total} 字节），已拒绝下载"),
        });
    }

    let update_dir = resolve_update_dir();
    fs::create_dir_all(&update_dir).map_err(|err| DesktopError::Update {
        operation: "create_temp_dir",
        detail: err.to_string(),
    })?;
    let part_path = update_dir.join(format!("{safe_name}.part"));
    let final_path = update_dir.join(&safe_name);
    let _ = fs::remove_file(&part_path);

    let file = File::create(&part_path).map_err(|err| DesktopError::Update {
        operation: "create_part_file",
        detail: err.to_string(),
    })?;
    let mut writer = BufWriter::with_capacity(64 * 1024, file);
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let started_at = Instant::now();
    let mut last_emit = Instant::now();

    let download_result: Result<(), DesktopError> = async {
        while let Some(chunk) = response.chunk().await.map_err(|err| DesktopError::Update {
            operation: "download_stream",
            detail: format!("下载流中断: {err}"),
        })? {
            if cancel_flag.load(Ordering::Relaxed) {
                emit_progress(
                    app,
                    UpdateDownloadProgress {
                        downloaded_bytes: downloaded,
                        total_bytes,
                        percent: compute_percent(downloaded, total_bytes),
                        speed_bytes_per_sec: 0,
                        status: "cancelled".to_owned(),
                    },
                );
                return Err(DesktopError::Update {
                    operation: "cancelled",
                    detail: "已取消下载".to_owned(),
                });
            }

            downloaded = downloaded.saturating_add(chunk.len() as u64);
            if downloaded > MAX_INSTALLER_BYTES {
                return Err(DesktopError::Update {
                    operation: "size_limit",
                    detail: "下载数据超出安全体积限制，已中止".to_owned(),
                });
            }

            writer
                .write_all(&chunk)
                .map_err(|err| DesktopError::Update {
                    operation: "write_part_file",
                    detail: err.to_string(),
                })?;
            hasher.update(&chunk);

            if last_emit.elapsed() >= PROGRESS_EMIT_INTERVAL {
                let elapsed_secs = started_at.elapsed().as_secs_f64().max(0.05);
                let speed = (downloaded as f64 / elapsed_secs) as u64;
                emit_progress(
                    app,
                    UpdateDownloadProgress {
                        downloaded_bytes: downloaded,
                        total_bytes,
                        percent: compute_percent(downloaded, total_bytes),
                        speed_bytes_per_sec: speed,
                        status: "downloading".to_owned(),
                    },
                );
                last_emit = Instant::now();
            }
        }
        writer.flush().map_err(|err| DesktopError::Update {
            operation: "flush_part_file",
            detail: err.to_string(),
        })?;
        Ok(())
    }
    .await;

    drop(writer);
    if let Err(err) = download_result {
        let _ = fs::remove_file(&part_path);
        return Err(err);
    }

    if downloaded == 0 {
        let _ = fs::remove_file(&part_path);
        return Err(DesktopError::Update {
            operation: "empty_download",
            detail: "下载的安装包为空，请重试".to_owned(),
        });
    }

    emit_progress(
        app,
        UpdateDownloadProgress {
            downloaded_bytes: downloaded,
            total_bytes: total_bytes.or(Some(downloaded)),
            percent: Some(100),
            speed_bytes_per_sec: 0,
            status: "verifying".to_owned(),
        },
    );

    let computed_sha256 = hex::encode(hasher.finalize());
    let verified = if let Some(expected) = expected_hash {
        if !verify_sha256_match(&computed_sha256, &expected) {
            let _ = fs::remove_file(&part_path);
            return Err(DesktopError::Update {
                operation: "sha256_mismatch",
                detail: "安装包 SHA-256 完整性校验失败，已自动删除损坏文件，请重试或切换直连下载"
                    .to_owned(),
            });
        }
        true
    } else {
        false
    };

    let _ = fs::remove_file(&final_path);
    fs::rename(&part_path, &final_path).map_err(|err| {
        let _ = fs::remove_file(&part_path);
        DesktopError::Update {
            operation: "finalize_file",
            detail: err.to_string(),
        }
    })?;

    state.set_verified_update_installer(VerifiedUpdateInstaller {
        path: final_path.clone(),
        version: version.clone(),
        sha256: computed_sha256.clone(),
    })?;

    emit_progress(
        app,
        UpdateDownloadProgress {
            downloaded_bytes: downloaded,
            total_bytes: Some(downloaded),
            percent: Some(100),
            speed_bytes_per_sec: 0,
            status: "ready".to_owned(),
        },
    );

    Ok(DownloadedUpdateInfo {
        version,
        file_name: safe_name,
        file_path: final_path.to_string_lossy().into_owned(),
        size: downloaded,
        sha256: computed_sha256,
        verified,
    })
}

fn compute_percent(downloaded: u64, total: Option<u64>) -> Option<u8> {
    let total = total.filter(|&t| t > 0)?;
    let pct = ((downloaded as f64 / total as f64) * 100.0).clamp(0.0, 100.0);
    Some(pct.round() as u8)
}

pub fn verify_sha256_match(computed: &str, expected: &str) -> bool {
    computed.eq_ignore_ascii_case(expected.trim())
}

/// Launches the previously downloaded & verified Windows installer and cleanly exits CozyDesk.
pub fn install_downloaded_update(app: &AppHandle) -> Result<(), DesktopError> {
    let state = app.state::<AppState>();
    let installer = state
        .get_verified_update_installer()?
        .ok_or_else(|| DesktopError::Update {
            operation: "no_installer",
            detail: "尚未下载待安装的新版本安装包，请先点击下载".to_owned(),
        })?;

    if !installer.path.is_file() {
        return Err(DesktopError::Update {
            operation: "installer_missing",
            detail: "已下载的安装包已被系统清理，请重新下载".to_owned(),
        });
    }

    // Refresh the verified exit recovery checkpoint (store.last-good.json) before
    // exiting into the installer, matching normal tray quit safety guarantees.
    if let Ok(store_path) = crate::storage::resolve_store_path(app) {
        let io_lock = state.store_io_lock();
        if let Ok(_guard) = io_lock.lock()
            && let Err(err) = crate::backup::checkpoint(&store_path)
        {
            tracing::warn!(%err, "could not refresh exit recovery checkpoint before update");
        }
    }

    launch_verified_installer(app, &installer.path)
}

#[cfg(windows)]
fn launch_verified_installer(app: &AppHandle, path: &Path) -> Result<(), DesktopError> {
    use std::process::Command;

    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();

    let mut cmd = if ext == "msi" {
        let mut c = Command::new("msiexec.exe");
        c.arg("/i").arg(path).arg("/passive");
        c
    } else {
        // Tauri v2 NSIS installer supports passive progress (/P) and update mode (/UPDATE).
        let mut c = Command::new(path);
        c.args(["/P", "/UPDATE"]);
        c
    };

    // Detach wallpaper child window and stop watchers BEFORE spawning installer so
    // files are unlocked smoothly when CozyDesk exits.
    app.state::<AppState>().signal_shutdown();
    if let Some(wp_window) = app.get_webview_window(WALLPAPER_WINDOW_LABEL) {
        win_desktop::detach_wallpaper_layer(&wp_window);
    }

    cmd.spawn().map_err(|err| DesktopError::Update {
        operation: "spawn_installer",
        detail: format!("启动安装程序失败: {err}"),
    })?;

    let handle = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(250));
        handle.exit(0);
    });
    Ok(())
}

#[cfg(not(windows))]
fn launch_verified_installer(_app: &AppHandle, _path: &Path) -> Result<(), DesktopError> {
    let _ = (WALLPAPER_WINDOW_LABEL, win_desktop::strip_verbatim_prefix);
    Err(DesktopError::Update {
        operation: "unsupported_os",
        detail: "一键自动安装仅支持 Windows 客户端，请点击「浏览器打开下载页」查看发布包"
            .to_owned(),
    })
}

/// Opens a validated CozyDesk GitHub page in the user's default browser.
pub fn open_external_url(raw_url: &str) -> Result<(), DesktopError> {
    let valid_url = validate_external_repo_url(raw_url)?;
    open_url_platform(valid_url.as_str())
}

#[cfg(windows)]
fn open_url_platform(url: &str) -> Result<(), DesktopError> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|err| DesktopError::Update {
            operation: "open_browser",
            detail: format!("无法打开浏览器: {err}"),
        })?;
    Ok(())
}

#[cfg(target_os = "macos")]
fn open_url_platform(url: &str) -> Result<(), DesktopError> {
    std::process::Command::new("open")
        .arg(url)
        .spawn()
        .map_err(|err| DesktopError::Update {
            operation: "open_browser",
            detail: err.to_string(),
        })?;
    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_url_platform(url: &str) -> Result<(), DesktopError> {
    std::process::Command::new("xdg-open")
        .arg(url)
        .spawn()
        .map_err(|err| DesktopError::Update {
            operation: "open_browser",
            detail: err.to_string(),
        })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_semver_with_or_without_v_prefix() {
        assert_eq!(parse_semver("v0.5.4").unwrap(), Version::new(0, 5, 4));
        assert_eq!(parse_semver("V0.5.10").unwrap(), Version::new(0, 5, 10));
        assert_eq!(parse_semver("0.6.0").unwrap(), Version::new(0, 6, 0));
        assert!(parse_semver("v0.5.10").unwrap() > parse_semver("0.5.4").unwrap());
        assert!(parse_semver("invalid").is_err());
    }

    #[test]
    fn parses_latest_manifest_and_detects_update() {
        let raw = r#"{
            "version": "0.5.5",
            "title": "CozyDesk v0.5.5",
            "notes": "支持在线更新与性能优化",
            "pubDate": "2026-12-30T02:00:00Z",
            "releaseUrl": "https://github.com/jinbilianshao99/CozyDesk/releases/tag/v0.5.5",
            "installer": {
                "name": "CozyDesk_0.5.5_x64-setup.exe",
                "url": "https://github.com/jinbilianshao99/CozyDesk/releases/download/v0.5.5/CozyDesk_0.5.5_x64-setup.exe",
                "size": 19591494,
                "sha256": "a9f0a2500fb8fb942e5948ce9bf60347b7862f8bba0192ddc947dde73c780ce4"
            }
        }"#;
        let current = Version::new(0, 5, 4);
        let parsed = parse_manifest_json(raw, &current).unwrap();
        assert!(parsed.has_update);
        assert_eq!(parsed.latest_version, "0.5.5");
        assert_eq!(
            parsed.asset_name.as_deref(),
            Some("CozyDesk_0.5.5_x64-setup.exe")
        );
        assert_eq!(
            parsed.asset_sha256.as_deref(),
            Some("a9f0a2500fb8fb942e5948ce9bf60347b7862f8bba0192ddc947dde73c780ce4")
        );
        assert_eq!(parsed.source, "manifest");

        // Same or older version should not report update.
        let newer = Version::new(0, 5, 5);
        assert!(!parse_manifest_json(raw, &newer).unwrap().has_update);
    }

    #[test]
    fn parses_github_api_and_prefers_nsis_setup_with_digest() {
        let raw = r#"{
            "tag_name": "v0.5.5",
            "name": "CozyDesk v0.5.5",
            "body": "性能升级与在线更新",
            "published_at": "2026-12-30T02:00:00Z",
            "html_url": "https://github.com/jinbilianshao99/CozyDesk/releases/tag/v0.5.5",
            "assets": [
                {
                    "name": "CozyDesk_0.5.5_x64_zh-CN.msi",
                    "browser_download_url": "https://github.com/jinbilianshao99/CozyDesk/releases/download/v0.5.5/CozyDesk_0.5.5_x64_zh-CN.msi",
                    "size": 20828160,
                    "digest": "sha256:d72c32f8a41bc44353cd59a90f0249478e18aec6a9bd3b840328230c7f40b32f"
                },
                {
                    "name": "CozyDesk_0.5.5_x64-setup.exe",
                    "browser_download_url": "https://github.com/jinbilianshao99/CozyDesk/releases/download/v0.5.5/CozyDesk_0.5.5_x64-setup.exe",
                    "size": 19591494,
                    "digest": "sha256:A9F0A2500FB8FB942E5948CE9BF60347B7862F8BBA0192DDC947DDE73C780CE4"
                }
            ]
        }"#;
        let current = Version::new(0, 5, 4);
        let parsed = parse_github_api_json(raw, &current).unwrap();
        assert!(parsed.has_update);
        assert_eq!(
            parsed.asset_name.as_deref(),
            Some("CozyDesk_0.5.5_x64-setup.exe")
        );
        assert_eq!(
            parsed.asset_sha256.as_deref(),
            Some("a9f0a2500fb8fb942e5948ce9bf60347b7862f8bba0192ddc947dde73c780ce4")
        );
        assert_eq!(parsed.source, "github-api");
    }

    #[test]
    fn validates_urls_mirrors_filenames_and_sha256() {
        assert!(
            validate_release_asset_url(
                "https://github.com/jinbilianshao99/CozyDesk/releases/download/v0.5.4/CozyDesk_0.5.4_x64-setup.exe"
            )
            .is_ok()
        );
        assert!(
            validate_release_asset_url(
                "http://github.com/jinbilianshao99/CozyDesk/releases/download/v0.5.4/a.exe"
            )
            .is_err()
        );
        assert!(
            validate_release_asset_url("https://evil.example.com/CozyDesk_0.5.4_x64-setup.exe")
                .is_err()
        );
        assert!(
            validate_release_asset_url(
                "https://github.com/other/repo/releases/download/v1.0.0/a.exe"
            )
            .is_err()
        );

        assert!(
            validate_external_repo_url(
                "https://github.com/jinbilianshao99/CozyDesk/releases/tag/v0.5.4"
            )
            .is_ok()
        );
        assert!(validate_external_repo_url("https://example.com").is_err());

        assert_eq!(
            normalize_mirror_prefix(Some("https://mirror.example.com")).unwrap(),
            Some("https://mirror.example.com/".to_owned())
        );
        assert_eq!(normalize_mirror_prefix(Some("   ")).unwrap(), None);
        assert!(normalize_mirror_prefix(Some("http://mirror.example.com")).is_err());

        assert!(validate_installer_file_name("CozyDesk_0.5.5_x64-setup.exe").is_ok());
        assert!(validate_installer_file_name("../evil.exe").is_err());
        assert!(validate_installer_file_name("script.bat").is_err());

        assert!(verify_sha256_match(
            "a9f0a2500fb8fb942e5948ce9bf60347b7862f8bba0192ddc947dde73c780ce4",
            "A9F0A2500FB8FB942E5948CE9BF60347B7862F8BBA0192DDC947DDE73C780CE4"
        ));
        assert!(!verify_sha256_match("aaaa", "bbbb"));
    }
}
