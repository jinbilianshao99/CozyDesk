//! Validate imported journal records before the UI previews or replaces anything.
use std::collections::HashSet;
use std::path::Path;

use serde_json::Value;

use crate::{error::DesktopError, storage};

pub const BEFORE_IMPORT: &str = "store.before-import.json";
pub const LAST_GOOD: &str = "store.last-good.json";

fn invalid(detail: impl Into<String>) -> DesktopError {
    DesktopError::Storage {
        operation: "validate_journal",
        detail: detail.into(),
    }
}

fn valid_date(key: &str) -> bool {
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

/// All released v1 backups share the journal collections. Older optional
/// presentation fields are normalized by the frontend after validation.
pub fn validate(data: &Value) -> Result<(), DesktopError> {
    if data["version"].as_u64() != Some(1) {
        return Err(invalid("请选择 CozyDesk 版本 1 的手账备份"));
    }
    records(data, "todos", |v| {
        text(&v["text"])
            && v["done"].is_boolean()
            && matches!(v["category"].as_str(), Some("today" | "longterm"))
            && v["createdAt"].is_u64()
    })?;
    records(data, "plans", |v| {
        text(&v["title"])
            && color(v)
            && v["stars"]
                .as_f64()
                .is_some_and(|n| (0.0..=5.0).contains(&n) && (n * 2.0).fract() == 0.0)
    })?;
    let memos = records(data, "memos", |v| {
        v["title"].is_string()
            && v["content"].is_string()
            && matches!(v["theme"].as_str(), Some("cream" | "sakura" | "mint"))
            && v["updatedAt"].is_u64()
    })?;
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
        records(data, "countdowns", |v| {
            text(&v["title"]) && color(v) && v["targetDate"].as_str().is_some_and(valid_date)
        })?;
    }
    for field in ["wallpaper", "quote", "pomodoro", "typography"] {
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

/// Caller holds the store I/O lock. Never start replacing the journal until
/// the current on-disk data has been saved to a separate recovery point.
pub fn restore(path: &Path, data: &Value) -> Result<(), DesktopError> {
    validate(data)?;
    let previous = read(path)?;
    storage::save_store_to_path(&path.with_file_name(BEFORE_IMPORT), &previous)?;
    storage::save_store_to_path(path, data)
}

pub fn checkpoint(path: &Path) -> Result<(), DesktopError> {
    let data = read(path)?;
    storage::save_store_to_path(&path.with_file_name(LAST_GOOD), &data)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use serde_json::json;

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
}
