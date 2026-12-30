//! Validate imported journal records and manage daily local history backups.
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use serde::Serialize;
use serde_json::Value;

use crate::{error::DesktopError, storage};

pub const BEFORE_IMPORT: &str = "store.before-import.json";
pub const LAST_GOOD: &str = "store.last-good.json";
pub const HISTORY_DIR_NAME: &str = "history";
pub const MAX_HISTORY_FILES: usize = 30;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HistoryBackupEntry {
    pub file_name: String,
    pub date: String,
    pub size_bytes: u64,
    pub modified_at_ms: u64,
    pub todo_count: usize,
    pub memo_count: usize,
    pub plan_count: usize,
}

fn invalid(detail: impl Into<String>) -> DesktopError {
    DesktopError::Storage {
        operation: "validate_journal",
        detail: detail.into(),
    }
}

pub fn valid_date(key: &str) -> bool {
    let bytes = key.as_bytes();
    if bytes.len() != 10
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || !bytes
            .iter()
            .enumerate()
            .all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
    {
        return false;
    }
    let year = key[..4].parse::<u32>().unwrap_or_default();
    let month = key[5..7].parse::<u32>().unwrap_or_default();
    let day = key[8..].parse::<u32>().unwrap_or_default();
    let leap = year.is_multiple_of(4) && (!year.is_multiple_of(100) || year.is_multiple_of(400));
    let limit = match month {
        2 if leap => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        1..=12 => 31,
        _ => 0,
    };
    year > 0 && (1..=limit).contains(&day)
}

fn text(value: &Value) -> bool {
    value.as_str().is_some_and(|s| !s.trim().is_empty())
}

fn color(item: &Value) -> bool {
    matches!(
        item["color"].as_str(),
        Some("pink" | "green" | "blue" | "purple" | "yellow")
    )
}

fn records<'a>(
    data: &'a Value,
    name: &str,
    valid: impl Fn(&Value) -> bool,
) -> Result<HashSet<&'a str>, DesktopError> {
    let rows = data[name]
        .as_array()
        .ok_or_else(|| invalid(format!("缺少或无法识别 {name} 列表")))?;
    let mut ids = HashSet::with_capacity(rows.len());
    for (i, row) in rows.iter().enumerate() {
        let id = row["id"].as_str().unwrap_or_default();
        if id.trim().is_empty() || !ids.insert(id) || !valid(row) {
            return Err(invalid(format!("{name} 第 {} 条记录无效或编号重复", i + 1)));
        }
    }
    Ok(ids)
}

pub fn valid_time(raw: &str) -> bool {
    let b = raw.as_bytes();
    if b.len() != 5 || b[2] != b':' || !b[..2].iter().chain(&b[3..]).all(u8::is_ascii_digit) {
        return false;
    }
    let Ok(hour) = raw[0..2].parse::<u32>() else {
        return false;
    };
    let Ok(minute) = raw[3..5].parse::<u32>() else {
        return false;
    };
    hour <= 23 && minute <= 59
}

fn valid_optional_todo_fields(v: &Value) -> bool {
    if let Some(p) = v.get("priority")
        && !matches!(p.as_str(), Some("urgent" | "important" | "normal"))
    {
        return false;
    }
    if let Some(d) = v.get("dueDate")
        && !(d.is_null() || d.as_str().is_some_and(valid_date))
    {
        return false;
    }
    for time_field in ["dueTime", "remindAt"] {
        if let Some(t) = v.get(time_field)
            && !(t.is_null() || t.as_str().is_some_and(valid_time))
        {
            return false;
        }
    }
    if let Some(r) = v.get("reminderEnabled")
        && !r.is_boolean()
    {
        return false;
    }
    if let Some(rep) = v.get("repeat")
        && !matches!(
            rep.as_str(),
            Some("none" | "daily" | "weekdays" | "weekly" | "monthly")
        )
    {
        return false;
    }
    if v.get("repeatMonthDay")
        .is_some_and(|d| !d.is_null() && !d.as_u64().is_some_and(|n| (1..=31).contains(&n)))
        || v.get("successorCreated").is_some_and(|v| !v.is_boolean())
    {
        return false;
    }
    if let Some(dow) = v.get("repeatWeekday")
        && !(dow.is_null() || dow.as_u64().is_some_and(|n| n <= 6))
    {
        return false;
    }
    if let Some(tag) = v.get("tag")
        && !(tag.is_null() || tag.is_string())
    {
        return false;
    }
    if let Some(subs) = v.get("subtasks") {
        let Some(arr) = subs.as_array() else {
            return false;
        };
        if !arr.iter().all(|s| {
            s["id"].as_str().is_some_and(|id| !id.trim().is_empty())
                && text(&s["text"])
                && s["done"].is_boolean()
        }) {
            return false;
        }
    }
    if let Some(c) = v.get("completedAt")
        && !(c.is_null() || c.as_u64().is_some())
    {
        return false;
    }
    if let Some(o) = v.get("sortOrder")
        && !(o.is_null() || o.is_number())
    {
        return false;
    }
    true
}

fn valid_todo(v: &Value) -> bool {
    text(&v["text"])
        && v["done"].is_boolean()
        && matches!(v["category"].as_str(), Some("today" | "longterm"))
        && v["createdAt"].is_u64()
        && valid_optional_todo_fields(v)
}

fn valid_plan(v: &Value) -> bool {
    text(&v["title"])
        && color(v)
        && v["stars"]
            .as_f64()
            .is_some_and(|n| (0.0..=5.0).contains(&n) && (n * 2.0).fract() == 0.0)
}

fn valid_memo(v: &Value) -> bool {
    v["title"].is_string()
        && v["content"].is_string()
        && matches!(v["theme"].as_str(), Some("cream" | "sakura" | "mint"))
        && v["updatedAt"].is_u64()
}

fn valid_countdown(v: &Value) -> bool {
    text(&v["title"]) && color(v) && v["targetDate"].as_str().is_some_and(valid_date)
}

fn valid_schedule(v: &Value) -> bool {
    text(&v["title"])
        && color(v)
        && v["date"].as_str().is_some_and(valid_date)
        && v["startTime"].as_str().is_some_and(valid_time)
        && v.get("endTime")
            .is_none_or(|e| e.is_null() || e.as_str().is_some_and(valid_time))
        && v.get("done").is_none_or(Value::is_boolean)
}

/// All released v1 backups share the journal collections. Older optional
/// presentation fields are normalized by the frontend after validation.
pub fn validate(data: &Value) -> Result<(), DesktopError> {
    if data["version"].as_u64() != Some(1) {
        return Err(invalid("请选择 CozyDesk 版本 1 的手账备份"));
    }
    records(data, "todos", valid_todo)?;
    records(data, "plans", valid_plan)?;
    let memos = records(data, "memos", valid_memo)?;
    if !data["activeMemoId"]
        .as_str()
        .is_some_and(|id| memos.contains(id))
    {
        return Err(invalid("当前便签不存在"));
    }
    let checkins = data["calendarCheckIns"]
        .as_object()
        .ok_or_else(|| invalid("缺少月历记录"))?;
    for (key, v) in checkins {
        if !valid_date(key)
            || !v["note"].is_string()
            || !v["updatedAt"].is_u64()
            || !(v["stamp"].is_null()
                || matches!(
                    v["stamp"].as_str(),
                    Some("heart" | "star" | "cake" | "snowflake" | "flower")
                ))
        {
            return Err(invalid("月历日期或打卡内容无效"));
        }
    }
    if data.get("countdowns").is_some() {
        records(data, "countdowns", valid_countdown)?;
    }
    if data.get("trash").is_some() {
        records(data, "trash", |v| {
            let payload = &v["payload"];
            v["title"].is_string()
                && v["deletedAt"].is_u64()
                && text(&payload["id"])
                && match v["kind"].as_str() {
                    Some("todo") => valid_todo(payload),
                    Some("memo") => valid_memo(payload),
                    Some("plan") => valid_plan(payload),
                    Some("countdown") => valid_countdown(payload),
                    Some("schedule") => valid_schedule(payload),
                    _ => false,
                }
        })?;
    }
    if data.get("scheduleItems").is_some() {
        records(data, "scheduleItems", valid_schedule)?;
    }
    for field in [
        "wallpaper",
        "quote",
        "pomodoro",
        "typography",
        "shortcuts",
        "backupConfig",
        "todoSettings",
    ] {
        if data.get(field).is_some_and(|v| !v.is_object()) {
            return Err(invalid(format!("{field} 设置格式无效")));
        }
    }
    if !(data["layouts"].is_null() || data["layouts"].is_object())
        || data
            .get("onboardingCompleted")
            .is_some_and(|v| !v.is_boolean())
    {
        return Err(invalid("布局或引导设置格式无效"));
    }
    Ok(())
}

pub fn read(path: &Path) -> Result<Value, DesktopError> {
    let data = storage::load_backup_from_path(path)?;
    validate(&data)?;
    Ok(data)
}

/// Copies machine-local settings (`backupConfig`, `shortcuts`) from `previous`
/// onto `incoming` so an imported backup can never hijack local write paths
/// or OS-level global hotkeys.
fn preserve_local_settings(previous: &Value, incoming: &Value) -> Value {
    let mut sanitized = incoming.clone();
    if let Some(target_obj) = sanitized.as_object_mut() {
        // Restoring history must not replay an expired timer from another session.
        if let Some(settings) = target_obj
            .get_mut("pomodoro")
            .and_then(Value::as_object_mut)
        {
            settings.remove("timer");
        }
        for key in ["backupConfig", "shortcuts", "careReminders", "updater"] {
            match previous.get(key) {
                Some(local_value) => {
                    target_obj.insert(key.to_owned(), local_value.clone());
                }
                None => {
                    target_obj.remove(key);
                }
            }
        }
    }
    sanitized
}

/// Clears machine-local `backupConfig.customDir` and `updater.mirrorPrefix` before
/// writing an exported backup file so local paths or download mirrors are not carried across machines.
pub fn sanitize_for_export(data: &Value) -> Value {
    let mut exported = data.clone();
    if let Some(cfg) = exported
        .get_mut("backupConfig")
        .and_then(Value::as_object_mut)
    {
        cfg.insert("customDir".to_owned(), Value::Null);
    }
    if let Some(updater) = exported.get_mut("updater").and_then(Value::as_object_mut) {
        updater.insert("mirrorPrefix".to_owned(), Value::String(String::new()));
    }
    exported
}

/// Caller holds the store I/O lock. Never start replacing the journal until
/// the current on-disk data has been saved to a separate recovery point.
/// Preserves local `backupConfig`/`shortcuts` and today's history snapshot.
pub fn restore(path: &Path, data: &Value) -> Result<(), DesktopError> {
    restore_for_date(path, data, &current_date_key())
}

pub fn restore_for_date(path: &Path, data: &Value, date_key: &str) -> Result<(), DesktopError> {
    validate(data)?;
    let previous = read(path)?;
    storage::save_store_to_path(&path.with_file_name(BEFORE_IMPORT), &previous)?;
    // Capture today's pre-restore journal if today has no history snapshot yet,
    // and never overwrite an existing snapshot for today with an older backup.
    if let Err(err) = write_daily_backup(path, &previous, date_key, false) {
        tracing::warn!(%err, "failed to preserve today's pre-restore history snapshot");
    }
    let sanitized = preserve_local_settings(&previous, data);
    storage::save_store_to_path(path, &sanitized)
}

pub fn checkpoint(path: &Path) -> Result<(), DesktopError> {
    let data = read(path)?;
    storage::save_store_to_path(&path.with_file_name(LAST_GOOD), &data)
}

/// Resolves the `history/` folder alongside `store.json`.
pub fn history_dir(store_path: &Path) -> PathBuf {
    match store_path.parent() {
        Some(parent) => parent.join(HISTORY_DIR_NAME),
        None => PathBuf::from(HISTORY_DIR_NAME),
    }
}

/// Parses a strictly validated daily backup filename (`store-YYYY-MM-DD.json`)
/// and returns its date key, preventing any path traversal.
pub fn parse_history_file_date(file_name: &str) -> Option<&str> {
    let inner = file_name.strip_prefix("store-")?.strip_suffix(".json")?;
    if valid_date(inner) { Some(inner) } else { None }
}

/// Writes a daily history snapshot (`store-YYYY-MM-DD.json`) and prunes snapshots
/// exceeding `MAX_HISTORY_FILES`. When `force` is `false`, an existing snapshot
/// for `date_key` is preserved to avoid redundant disk writes during frequent edits.
pub fn write_daily_backup(
    store_path: &Path,
    data: &Value,
    date_key: &str,
    force: bool,
) -> Result<Option<PathBuf>, DesktopError> {
    if !valid_date(date_key) {
        return Err(invalid(format!("无效的备份日期: {date_key}")));
    }
    let dir = history_dir(store_path);
    let target = dir.join(format!("store-{date_key}.json"));
    if !force && target.exists() {
        return Ok(None);
    }

    validate(data)?;
    storage::save_store_to_path(&target, data)?;
    prune_history_backups(&dir, MAX_HISTORY_FILES);

    // Optional mirror to user-selected local backup directory (e.g. OneDrive).
    if let Some(custom_dir) = data
        .get("backupConfig")
        .and_then(|v| v.get("customDir"))
        .and_then(Value::as_str)
        .filter(|s| !s.trim().is_empty())
    {
        let mirror_dir = Path::new(custom_dir.trim());
        let mirror_error = |detail: String| DesktopError::Storage {
            operation: "mirror",
            detail: format!("本地恢复点已保存，外部备份失败。{detail}"),
        };
        if !mirror_dir.is_absolute() {
            return Err(mirror_error("请重新选择备份文件夹".into()));
        }
        let mirror_target = mirror_dir.join(format!("CozyDesk-backup-{date_key}.json"));
        storage::save_store_to_path(&mirror_target, data)
            .map_err(|err| mirror_error(err.to_string()))?;
    }

    Ok(Some(target))
}

fn prune_history_backups(dir: &Path, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    let mut dated_files: Vec<(String, PathBuf)> = entries
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            let name = path.file_name()?.to_str()?;
            let date = parse_history_file_date(name)?.to_owned();
            Some((date, path))
        })
        .collect();
    if dated_files.len() <= keep {
        return;
    }
    dated_files.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, path) in dated_files.into_iter().skip(keep) {
        if let Err(err) = fs::remove_file(&path) {
            tracing::warn!(%err, path = %path.display(), "failed to prune old history backup");
        }
    }
}

/// Lists available daily history backups sorted newest-first.
pub fn list_history_backups(store_path: &Path) -> Result<Vec<HistoryBackupEntry>, DesktopError> {
    let dir = history_dir(store_path);
    if !dir.is_dir() {
        return Ok(Vec::new());
    }

    let entries = fs::read_dir(&dir).map_err(|err| DesktopError::Storage {
        operation: "list_history",
        detail: err.to_string(),
    })?;

    let mut list = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let Some(date) = parse_history_file_date(file_name) else {
            continue;
        };
        let Ok(meta) = fs::metadata(&path) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        let modified_at_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        let (todo_count, memo_count, plan_count) = match read(&path) {
            Ok(data) => (
                data["todos"].as_array().map_or(0, Vec::len),
                data["memos"].as_array().map_or(0, Vec::len),
                data["plans"].as_array().map_or(0, Vec::len),
            ),
            Err(_) => continue,
        };

        list.push(HistoryBackupEntry {
            file_name: file_name.to_owned(),
            date: date.to_owned(),
            size_bytes: meta.len(),
            modified_at_ms,
            todo_count,
            memo_count,
            plan_count,
        });
    }

    list.sort_by(|a, b| b.date.cmp(&a.date));
    Ok(list)
}

/// Safely reads and validates a named daily backup strictly inside `history/`.
pub fn read_history_backup(store_path: &Path, file_name: &str) -> Result<Value, DesktopError> {
    if parse_history_file_date(file_name).is_none() {
        return Err(invalid("无效的历史备份文件名"));
    }
    let path = history_dir(store_path).join(file_name);
    read(&path)
}

/// Returns today's date string (`YYYY-MM-DD`) in local time (Windows) or UTC fallback.
pub fn current_date_key() -> String {
    #[cfg(windows)]
    {
        use windows::Win32::System::SystemInformation::GetLocalTime;
        // SAFETY: `GetLocalTime` writes into a valid local `SYSTEMTIME` buffer.
        let st = unsafe { GetLocalTime() };
        format!("{:04}-{:02}-{:02}", st.wYear, st.wMonth, st.wDay)
    }

    #[cfg(not(windows))]
    {
        use std::time::SystemTime;
        // Civil-from-days conversion (Howard Hinnant algorithm) in UTC.
        let secs = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs() as i64)
            .unwrap_or(0);
        let z = secs.div_euclid(86_400) + 719_468;
        let era = z.div_euclid(146_097);
        let doe = z - era * 146_097;
        let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
        let y = yoe + era * 400;
        let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
        let mp = (5 * doy + 2) / 153;
        let d = doy - (153 * mp + 2) / 5 + 1;
        let m = if mp < 10 { mp + 3 } else { mp - 9 };
        let year = if m <= 2 { y + 1 } else { y };
        format!("{year:04}-{m:02}-{d:02}")
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use serde_json::json;
    use std::time::SystemTime;

    fn unique_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!(
            "cozydesk_backup_test_{label}_{}_{nanos}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    pub(crate) fn journal(content: &str) -> Value {
        json!({
            "version": 1,
            "calendarCheckIns": {"2024-02-29": {"note": "闰日", "updatedAt": 1}},
            "plans": [{"id":"p", "title":"阅读", "color":"pink", "stars":2.5}],
            "todos": [{"id":"t", "text":"事项", "done":false, "category":"today", "createdAt":1}],
            "memos": [{"id":"m", "title":"", "content":content, "theme":"mint", "updatedAt":1}],
            "activeMemoId":"m",
            "layouts":null, "countdowns":[], "wallpaper":{}, "pomodoro":{}, "quote":{}
        })
    }

    #[test]
    fn legacy_backup_without_typography_is_accepted() {
        validate(&journal("日记")).unwrap();
    }

    #[test]
    fn accepts_optional_trash_shortcuts_and_backup_config() {
        let mut data = journal("带回收站");
        data["trash"] = json!([{
            "id": "tr-1",
            "kind": "todo",
            "title": "旧待办",
            "deletedAt": 12345,
            "payload": {"id": "t2", "text": "旧待办", "done": false, "category": "today", "createdAt": 1}
        }]);
        data["shortcuts"] = json!({"enabled": true});
        data["backupConfig"] = json!({"customDir": null});
        validate(&data).unwrap();
    }

    #[test]
    fn rejects_malformed_trash_before_it_can_be_restored() {
        for kind in ["todo", "memo", "plan", "countdown", "schedule"] {
            let mut data = journal("原文");
            data["trash"] = json!([{"id":"trash1","kind":kind,"title":"旧记录","deletedAt":1,"payload":{"id":"x"}}]);
            assert!(validate(&data).is_err());
        }
    }

    #[test]
    fn rejects_noncanonical_times_and_invalid_recurrence() {
        assert!(!valid_time("+1:00"));
        assert!(!valid_time("01:+1"));
        let mut data = journal("原文");
        data["todos"][0]["repeatMonthDay"] = json!(32);
        assert!(validate(&data).is_err());
    }

    #[test]
    fn rejects_unrelated_objects_invalid_records_and_unknown_versions() {
        assert!(validate(&json!({"message":"unrelated"})).is_err());
        for (field, bad) in [
            ("version", json!(2)),
            ("activeMemoId", json!("missing")),
            ("todos", json!([{"text":"missing fields"}])),
            (
                "plans",
                json!([{"id":"p","title":"plan","color":"pink","stars":6}]),
            ),
            ("memos", json!([])),
            ("wallpaper", json!("bad")),
            (
                "trash",
                json!([{"id":"x","kind":"unknown","title":"a","deletedAt":1,"payload":{}}]),
            ),
            (
                "calendarCheckIns",
                json!({"2025-02-29":{"note":"bad", "updatedAt":1}}),
            ),
            (
                "countdowns",
                json!([{"id":"c","title":"test","color":"blue","targetDate":"2026-04-31"}]),
            ),
        ] {
            let mut data = journal("text");
            data[field] = bad;
            assert!(validate(&data).is_err(), "{field}");
        }
        let mut data = journal("text");
        let item = data["todos"][0].clone();
        data["todos"].as_array_mut().unwrap().push(item);
        assert!(validate(&data).is_err());
    }

    #[test]
    fn daily_backup_writes_once_forces_overwrite_and_prunes_to_30() {
        let dir = unique_dir("history");
        let store_path = dir.join("store.json");
        let first = journal("第一版");
        let second = journal("第二版");

        assert!(
            write_daily_backup(&store_path, &first, "2026-12-26", false)
                .unwrap()
                .is_some()
        );
        // Non-forced second write on same day is skipped.
        assert!(
            write_daily_backup(&store_path, &second, "2026-12-26", false)
                .unwrap()
                .is_none()
        );
        let loaded = read_history_backup(&store_path, "store-2026-12-26.json").unwrap();
        assert_eq!(loaded, first);

        // Forced write updates today's snapshot.
        assert!(
            write_daily_backup(&store_path, &second, "2026-12-26", true)
                .unwrap()
                .is_some()
        );
        let loaded = read_history_backup(&store_path, "store-2026-12-26.json").unwrap();
        assert_eq!(loaded, second);

        // Seed 35 distinct daily files and verify prune keeps only latest 30.
        for day in 1..=28 {
            let key = format!("2026-11-{day:02}");
            write_daily_backup(&store_path, &first, &key, false).unwrap();
        }
        for day in 1..=7 {
            let key = format!("2026-12-{day:02}");
            write_daily_backup(&store_path, &first, &key, false).unwrap();
        }
        let listed = list_history_backups(&store_path).unwrap();
        assert_eq!(listed.len(), MAX_HISTORY_FILES);
        assert_eq!(listed[0].date, "2026-12-26");
        assert_eq!(listed.last().unwrap().date, "2026-11-07");

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn history_backup_rejects_path_traversal() {
        let dir = unique_dir("traversal");
        let store_path = dir.join("store.json");
        assert!(read_history_backup(&store_path, "../store.json").is_err());
        assert!(read_history_backup(&store_path, "store-2026-99-99.json").is_err());
        assert!(read_history_backup(&store_path, "store.before-import.json").is_err());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn failed_mirror_preserves_local_data_and_can_be_retried() {
        let dir = unique_dir("mirror_retry");
        let store = dir.join("store.json");
        let mirror = dir.join("external");
        let mut data = journal("本地");
        data["backupConfig"] = json!({"customDir": mirror});
        storage::save_store_to_path(&store, &data).unwrap();
        fs::write(&mirror, "occupied").unwrap();
        let date = "2026-12-26";
        let err = write_daily_backup(&store, &data, date, false).unwrap_err();
        assert!(matches!(
            err,
            DesktopError::Storage {
                operation: "mirror",
                ..
            }
        ));
        assert_eq!(read(&store).unwrap(), data);
        assert_eq!(
            read(&history_dir(&store).join("store-2026-12-26.json")).unwrap(),
            data
        );
        fs::remove_file(&mirror).unwrap();
        write_daily_backup(&store, &data, date, true).unwrap();
        assert_eq!(
            read(&mirror.join("CozyDesk-backup-2026-12-26.json")).unwrap(),
            data
        );
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn daily_backup_mirrors_to_custom_dir() {
        let dir = unique_dir("mirror");
        let mirror = dir.join("onedrive");
        let store_path = dir.join("store.json");
        let mut data = journal("同步镜像");
        data["backupConfig"] = json!({"customDir": mirror.to_string_lossy()});

        write_daily_backup(&store_path, &data, "2026-12-26", true).unwrap();
        let mirrored_path = mirror.join("CozyDesk-backup-2026-12-26.json");
        assert_eq!(read(&mirrored_path).unwrap(), data);

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn restore_preserves_local_backup_config_and_todays_history_snapshot() {
        let dir = unique_dir("restore_guard");
        let store_path = dir.join("store.json");
        let local_mirror = dir.join("user-onedrive");
        let foreign_mirror = dir.join("untrusted-mirror");

        let mut current = journal("今日最新内容");
        current["backupConfig"] = json!({"customDir": local_mirror.to_string_lossy()});
        current["careReminders"] = json!({"intervals":{"water": 0}});
        current["shortcuts"] = json!({"enabled": false, "bindings": {}});
        storage::save_store_to_path(&store_path, &current).unwrap();

        let mut imported = journal("一周前旧备份");
        imported["backupConfig"] = json!({"customDir": foreign_mirror.to_string_lossy()});
        imported["shortcuts"] =
            json!({"enabled": true, "bindings": {"quickCapture": "Ctrl+Alt+K"}});

        imported["careReminders"] = json!({"intervals":{"water": 30}});
        imported["pomodoro"] = json!({"timer": {"endsAt": 1}, "completedSessions": 9});
        // Case 1: today has no history snapshot yet -> restore captures `current` as today's snapshot
        // and keeps local backupConfig/shortcuts instead of inheriting foreign ones.
        restore_for_date(&store_path, &imported, "2026-12-26").unwrap();

        let active = read(&store_path).unwrap();
        assert_eq!(active["memos"][0]["content"], "一周前旧备份");
        assert_eq!(active["careReminders"], current["careReminders"]);
        assert_eq!(active["pomodoro"], json!({"completedSessions":9}));
        assert_eq!(active["backupConfig"], current["backupConfig"]);
        assert_eq!(active["shortcuts"], current["shortcuts"]);
        assert!(!foreign_mirror.exists());

        let today_snapshot = read_history_backup(&store_path, "store-2026-12-26.json").unwrap();
        assert_eq!(today_snapshot["memos"][0]["content"], "今日最新内容");

        // Case 2: today already has a history snapshot -> restoring another old backup must NOT overwrite it.
        let older = journal("更早的备份");
        restore_for_date(&store_path, &older, "2026-12-26").unwrap();
        let today_snapshot_after =
            read_history_backup(&store_path, "store-2026-12-26.json").unwrap();
        assert_eq!(today_snapshot_after["memos"][0]["content"], "今日最新内容");

        // Export strips local customDir so exported files do not leak machine paths.
        let exported = sanitize_for_export(&current);
        assert_eq!(exported["backupConfig"]["customDir"], Value::Null);

        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn validates_v07_smart_todo_and_schedule_items() {
        let mut data = journal("智能效率桌面");
        data["todos"] = json!([{
            "id": "t-smart",
            "text": "交报告",
            "done": false,
            "category": "today",
            "createdAt": 1000,
            "priority": "urgent",
            "dueDate": "2026-12-27",
            "dueTime": "15:00",
            "remindAt": "15:00",
            "reminderEnabled": true,
            "repeat": "weekly",
            "repeatWeekday": 1,
            "tag": "工作",
            "subtasks": [{"id": "s1", "text": "整理数据", "done": false}],
            "sortOrder": 0
        }]);
        data["todoSettings"] = json!({"customTags": ["工作", "学习"], "autoPostpone": true});
        data["scheduleItems"] = json!([{
            "id": "sch-1",
            "date": "2026-12-26",
            "startTime": "09:30",
            "endTime": "10:30",
            "title": "产品评审",
            "color": "blue",
            "done": false
        }]);
        validate(&data).unwrap();

        let mut bad_time = data.clone();
        bad_time["todos"][0]["dueTime"] = json!("25:99");
        assert!(validate(&bad_time).is_err());

        let mut bad_schedule = data.clone();
        bad_schedule["scheduleItems"][0]["startTime"] = json!("9am");
        assert!(validate(&bad_schedule).is_err());
    }
}
