use serde::Serialize;
use thiserror::Error;

/// Structured errors returned by CozyDesk backend operations and Tauri commands.
#[derive(Debug, Error)]
pub enum DesktopError {
    #[error("主窗口不存在: {0}")]
    WindowNotFound(String),

    #[cfg_attr(not(windows), allow(dead_code))]
    #[error("获取原生窗口句柄失败: {0}")]
    WindowHandle(String),

    #[cfg_attr(not(windows), allow(dead_code))]
    #[error("Win32 桌面底层操作失败 ({operation}): {detail}")]
    Win32 {
        operation: &'static str,
        detail: String,
    },

    #[error("应用状态锁异常")]
    StateLock,

    #[error("系统托盘操作失败: {0}")]
    Tray(String),

    #[error("本地存储操作失败 ({operation}): {detail}")]
    Storage {
        operation: &'static str,
        detail: String,
    },

    #[error("壁纸操作失败 ({operation}): {detail}")]
    Wallpaper {
        operation: &'static str,
        detail: String,
    },

    #[error("系统功能调用失败 ({operation}): {detail}")]
    System {
        operation: &'static str,
        detail: String,
    },

    #[error("在线更新失败 ({operation}): {detail}")]
    Update {
        operation: &'static str,
        detail: String,
    },

    #[error("Tauri 运行时错误: {0}")]
    Tauri(#[from] tauri::Error),
}

impl Serialize for DesktopError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(&self.to_string())
    }
}
