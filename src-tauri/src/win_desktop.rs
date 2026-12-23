use std::path::Path;

use tauri::WebviewWindow;

use crate::error::DesktopError;

/// Strips the Windows extended-length verbatim path prefix (`\\?\`) so Win32
/// APIs such as `SystemParametersInfoW(SPI_SETDESKWALLPAPER)` accept the path.
pub(crate) fn strip_verbatim_prefix(path: &str) -> &str {
    path.strip_prefix(r"\\?\").unwrap_or(path)
}

/// Returns `true` when the file extension can be passed directly to
/// `SystemParametersInfoW(SPI_SETDESKWALLPAPER)`.
pub(crate) fn is_supported_system_wallpaper_ext(ext: &str) -> bool {
    matches!(
        ext.to_ascii_lowercase().as_str(),
        "png" | "jpg" | "jpeg" | "bmp"
    )
}

/// Returns `true` when a window rectangle covers (or exceeds) a monitor rectangle.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn rect_covers_monitor(win: (i32, i32, i32, i32), mon: (i32, i32, i32, i32)) -> bool {
    // Allow 1px tolerance for DPI rounding on borderless fullscreen apps.
    win.0 <= mon.0 + 1 && win.1 <= mon.1 + 1 && win.2 >= mon.2 - 1 && win.3 >= mon.3 - 1
}

/// Returns `true` for desktop shell / taskbar window classes that should never
/// count as a fullscreen foreground application.
#[cfg(test)]
pub(crate) fn is_ignored_shell_class(class_name: &str) -> bool {
    matches!(
        class_name,
        "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
    )
}

/// Zero-allocation UTF-16 comparison against ignored desktop shell window classes.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn is_ignored_shell_class_utf16(class_utf16: &[u16]) -> bool {
    const PROGMAN: &[u16] = &[
        b'P' as u16,
        b'r' as u16,
        b'o' as u16,
        b'g' as u16,
        b'm' as u16,
        b'a' as u16,
        b'n' as u16,
    ];
    const WORKERW: &[u16] = &[
        b'W' as u16,
        b'o' as u16,
        b'r' as u16,
        b'k' as u16,
        b'e' as u16,
        b'r' as u16,
        b'W' as u16,
    ];
    const SHELL_TRAY: &[u16] = &[
        b'S' as u16,
        b'h' as u16,
        b'e' as u16,
        b'l' as u16,
        b'l' as u16,
        b'_' as u16,
        b'T' as u16,
        b'r' as u16,
        b'a' as u16,
        b'y' as u16,
        b'W' as u16,
        b'n' as u16,
        b'd' as u16,
    ];
    const SHELL_SEC_TRAY: &[u16] = &[
        b'S' as u16,
        b'h' as u16,
        b'e' as u16,
        b'l' as u16,
        b'l' as u16,
        b'_' as u16,
        b'S' as u16,
        b'e' as u16,
        b'c' as u16,
        b'o' as u16,
        b'n' as u16,
        b'd' as u16,
        b'a' as u16,
        b'r' as u16,
        b'y' as u16,
        b'T' as u16,
        b'r' as u16,
        b'a' as u16,
        b'y' as u16,
        b'W' as u16,
        b'n' as u16,
        b'd' as u16,
    ];
    class_utf16 == PROGMAN
        || class_utf16 == WORKERW
        || class_utf16 == SHELL_TRAY
        || class_utf16 == SHELL_SEC_TRAY
}

#[cfg(windows)]
mod platform {
    use core::ffi::c_void;
    use std::fs;
    use std::path::Path;

    use tauri::WebviewWindow;
    use windows::Win32::Foundation::{BOOL, HWND, LPARAM, LRESULT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MONITOR_DEFAULTTONEAREST, MONITORINFO, MonitorFromWindow,
    };
    use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, GWL_EXSTYLE, GWLP_HWNDPARENT, GetClassNameW,
        GetForegroundWindow, GetWindowLongPtrW, GetWindowRect, HWND_BOTTOM, IsIconic,
        IsWindowVisible, SC_MINIMIZE, SPI_GETWORKAREA, SPI_SETDESKWALLPAPER, SPI_SETWORKAREA,
        SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
        SetWindowLongPtrW, SetWindowPos, SystemParametersInfoW, WINDOWPOS, WM_DISPLAYCHANGE,
        WM_NCDESTROY, WM_SETTINGCHANGE, WM_SYSCOMMAND, WM_WINDOWPOSCHANGING, WS_EX_APPWINDOW,
        WS_EX_LAYERED, WS_EX_NOREDIRECTIONBITMAP, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT,
    };
    use windows::core::w;

    use super::{
        is_ignored_shell_class_utf16, is_supported_system_wallpaper_ext, rect_covers_monitor,
        strip_verbatim_prefix,
    };
    use crate::error::DesktopError;

    const DESKTOP_SUBCLASS_ID: usize = 0xC021_DE5C;

    /// Computes updated `GWL_EXSTYLE` for a desktop widget window:
    /// adds `WS_EX_TOOLWINDOW` and strips `WS_EX_APPWINDOW` so it stays hidden
    /// from both the taskbar and `Alt+Tab`.
    pub(crate) fn compute_tool_window_ex_style(current: isize) -> isize {
        (current | WS_EX_TOOLWINDOW.0 as isize) & !(WS_EX_APPWINDOW.0 as isize)
    }

    /// Computes updated `GWL_EXSTYLE` when toggling click-through mode.
    ///
    /// When enabling click-through, `WS_EX_TRANSPARENT` is set. `WS_EX_LAYERED`
    /// is added only when `WS_EX_NOREDIRECTIONBITMAP` is absent so DirectComposition
    /// transparency used by WebView2 is not corrupted.
    pub(crate) fn compute_click_through_ex_style(current: isize, enabled: bool) -> isize {
        if enabled {
            let mut next = current | WS_EX_TRANSPARENT.0 as isize;
            if (current & WS_EX_NOREDIRECTIONBITMAP.0 as isize) == 0 {
                next |= WS_EX_LAYERED.0 as isize;
            }
            next
        } else {
            current & !(WS_EX_TRANSPARENT.0 as isize)
        }
    }

    /// Returns `true` when `WM_SYSCOMMAND` attempts to minimize the window.
    pub(crate) fn should_block_syscommand(wparam: usize) -> bool {
        (wparam & 0xFFF0) == SC_MINIMIZE as usize
    }

    fn extract_hwnd(window: &WebviewWindow) -> Result<HWND, DesktopError> {
        let raw = window
            .hwnd()
            .map_err(|err| DesktopError::WindowHandle(err.to_string()))?;
        Ok(HWND(raw.0))
    }

    pub fn main_window_hwnd_raw(window: &WebviewWindow) -> Option<isize> {
        window.hwnd().ok().map(|raw| raw.0 as isize)
    }

    fn apply_work_area_bounds(hwnd: HWND) -> Result<(), DesktopError> {
        let mut rect = RECT::default();
        // SAFETY: `rect` is a valid, properly aligned writable `RECT` stack buffer.
        unsafe {
            SystemParametersInfoW(
                SPI_GETWORKAREA,
                0,
                Some((&raw mut rect).cast::<c_void>()),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            )
        }
        .map_err(|err| DesktopError::Win32 {
            operation: "SystemParametersInfoW(SPI_GETWORKAREA)",
            detail: err.to_string(),
        })?;

        let width = (rect.right - rect.left).max(1);
        let height = (rect.bottom - rect.top).max(1);

        // SAFETY: `hwnd` is the live main window handle owned by this Tauri app.
        unsafe {
            SetWindowPos(
                hwnd,
                HWND_BOTTOM,
                rect.left,
                rect.top,
                width,
                height,
                SWP_NOACTIVATE | SWP_FRAMECHANGED | SWP_SHOWWINDOW,
            )
        }
        .map_err(|err| DesktopError::Win32 {
            operation: "SetWindowPos(work_area)",
            detail: err.to_string(),
        })?;

        tracing::info!(
            left = rect.left,
            top = rect.top,
            width,
            height,
            "applied primary work-area bounds at HWND_BOTTOM"
        );
        Ok(())
    }

    struct ShellOwnerSearch {
        owner: Option<HWND>,
    }

    unsafe extern "system" fn enum_windows_find_shell_host(hwnd: HWND, lparam: LPARAM) -> BOOL {
        // SAFETY: `FindWindowExW` only inspects existing desktop child windows.
        let def_view = unsafe { FindWindowExW(hwnd, None, w!("SHELLDLL_DefView"), None) };
        if let Ok(found) = def_view
            && !found.is_invalid()
        {
            let state_ptr = lparam.0 as *mut ShellOwnerSearch;
            if !state_ptr.is_null() {
                // SAFETY: `state_ptr` points to the stack-allocated `ShellOwnerSearch`
                // alive for the synchronous duration of `EnumWindows`.
                unsafe {
                    (*state_ptr).owner = Some(hwnd);
                }
            }
            return BOOL(0);
        }
        BOOL(1)
    }

    /// Locates the desktop shell window (`Progman` or `WorkerW`) that hosts `SHELLDLL_DefView`.
    /// Setting it as owner via `GWLP_HWNDPARENT` keeps CozyDesk visible on `Win + D`
    /// while remaining interactive and beneath normal application windows.
    fn find_desktop_shell_owner() -> Option<HWND> {
        // SAFETY: Standard Win32 window lookups with static UTF-16 class literals.
        if let Ok(progman) = unsafe { FindWindowW(w!("Progman"), None) }
            && !progman.is_invalid()
        {
            let direct = unsafe { FindWindowExW(progman, None, w!("SHELLDLL_DefView"), None) };
            if let Ok(def_view) = direct
                && !def_view.is_invalid()
            {
                return Some(progman);
            }
        }

        let mut search = ShellOwnerSearch { owner: None };
        let lparam = LPARAM((&raw mut search) as isize);
        // SAFETY: `search` outlives the synchronous `EnumWindows` callback loop.
        let _ = unsafe { EnumWindows(Some(enum_windows_find_shell_host), lparam) };
        if search.owner.is_some() {
            return search.owner;
        }

        // Fallback to Progman if present.
        // SAFETY: Read-only lookup for static class name.
        unsafe { FindWindowW(w!("Progman"), None) }
            .ok()
            .filter(|hwnd| !hwnd.is_invalid())
    }

    fn apply_desktop_owner(hwnd: HWND) {
        match find_desktop_shell_owner() {
            Some(owner) => {
                // SAFETY: `owner` is a valid desktop shell top-level HWND retrieved above;
                // setting `GWLP_HWNDPARENT` changes only ownership (not child parenting),
                // avoiding cross-process WebView2 child-input pitfalls.
                unsafe {
                    SetWindowLongPtrW(hwnd, GWLP_HWNDPARENT, owner.0 as isize);
                }
                tracing::info!(owner = ?owner.0, "attached main window owner to desktop shell");
            }
            None => {
                tracing::warn!(
                    "desktop shell owner (Progman/WorkerW) not found; relying on subclass guards"
                );
            }
        }
    }

    unsafe extern "system" fn desktop_subclass_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
        _uid_subclass: usize,
        _ref_data: usize,
    ) -> LRESULT {
        match msg {
            WM_WINDOWPOSCHANGING => {
                let wp = lparam.0 as *mut WINDOWPOS;
                if !wp.is_null() {
                    // SAFETY: Windows guarantees `lparam` points to a mutable `WINDOWPOS`
                    // during `WM_WINDOWPOSCHANGING`.
                    unsafe {
                        (*wp).hwndInsertAfter = HWND_BOTTOM;
                        (*wp).flags &= !SWP_NOZORDER;
                    }
                }
            }
            WM_SYSCOMMAND => {
                if should_block_syscommand(wparam.0) {
                    tracing::debug!("blocked SC_MINIMIZE to stay visible on Win+D");
                    return LRESULT(0);
                }
            }
            WM_DISPLAYCHANGE => {
                if let Err(err) = apply_work_area_bounds(hwnd) {
                    tracing::warn!(%err, "failed to reapply work-area on WM_DISPLAYCHANGE");
                }
            }
            WM_SETTINGCHANGE => {
                if wparam.0 == SPI_SETWORKAREA.0 as usize
                    && let Err(err) = apply_work_area_bounds(hwnd)
                {
                    tracing::warn!(%err, "failed to reapply work-area on SPI_SETWORKAREA");
                }
            }
            WM_NCDESTROY => {
                // SAFETY: Removing our own subclass handler on window destruction prevents
                // dangling callbacks.
                unsafe {
                    let _ = RemoveWindowSubclass(
                        hwnd,
                        Some(desktop_subclass_proc),
                        DESKTOP_SUBCLASS_ID,
                    );
                }
            }
            _ => {}
        }

        // SAFETY: Delegates unhandled messages cleanly down the Win32 subclass chain.
        unsafe { DefSubclassProc(hwnd, msg, wparam, lparam) }
    }

    fn install_subclass(hwnd: HWND) -> Result<(), DesktopError> {
        // SAFETY: Removing any existing subclass with the same callback/ID makes
        // re-installation idempotent; `hwnd` is owned by this thread/process.
        unsafe {
            let _ = RemoveWindowSubclass(hwnd, Some(desktop_subclass_proc), DESKTOP_SUBCLASS_ID);
            if !SetWindowSubclass(hwnd, Some(desktop_subclass_proc), DESKTOP_SUBCLASS_ID, 0)
                .as_bool()
            {
                return Err(DesktopError::Win32 {
                    operation: "SetWindowSubclass",
                    detail: "SetWindowSubclass returned FALSE".to_owned(),
                });
            }
        }
        Ok(())
    }

    pub fn attach_desktop_bottom(window: &WebviewWindow) -> Result<(), DesktopError> {
        let hwnd = extract_hwnd(window)?;

        // SAFETY: Reads and updates extended style bits on our own main window handle.
        let current_ex_style = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) };
        let next_ex_style = compute_tool_window_ex_style(current_ex_style);
        unsafe {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next_ex_style);
        }

        apply_desktop_owner(hwnd);
        install_subclass(hwnd)?;
        apply_work_area_bounds(hwnd)?;

        tracing::info!(
            hwnd = ?hwnd.0,
            prev_ex_style = format_args!("{current_ex_style:#x}"),
            next_ex_style = format_args!("{next_ex_style:#x}"),
            "CozyDesk desktop-bottom layer attached"
        );
        Ok(())
    }

    pub fn reapply_desktop_bottom(window: &WebviewWindow) -> Result<(), DesktopError> {
        let hwnd = extract_hwnd(window)?;
        apply_desktop_owner(hwnd);
        apply_work_area_bounds(hwnd)
    }

    pub fn set_click_through(window: &WebviewWindow, enabled: bool) -> Result<(), DesktopError> {
        let hwnd = extract_hwnd(window)?;

        // SAFETY: Reads and updates `WS_EX_TRANSPARENT` (and `WS_EX_LAYERED` when needed)
        // on our own main window handle.
        let current_ex_style = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) };
        let next_ex_style = compute_click_through_ex_style(current_ex_style, enabled);
        unsafe {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next_ex_style);
            SetWindowPos(
                hwnd,
                HWND_BOTTOM,
                0,
                0,
                0,
                0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_FRAMECHANGED,
            )
        }
        .map_err(|err| DesktopError::Win32 {
            operation: "SetWindowPos(click_through)",
            detail: err.to_string(),
        })?;

        tracing::info!(
            enabled,
            prev_ex_style = format_args!("{current_ex_style:#x}"),
            next_ex_style = format_args!("{next_ex_style:#x}"),
            "updated WS_EX_TRANSPARENT click-through style"
        );
        Ok(())
    }

    pub fn set_system_wallpaper(path: &Path) -> Result<(), DesktopError> {
        if !path.is_file() {
            return Err(DesktopError::Wallpaper {
                operation: "set_system_wallpaper",
                detail: "壁纸文件不存在".to_owned(),
            });
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or_default();
        if !is_supported_system_wallpaper_ext(ext) {
            return Err(DesktopError::Wallpaper {
                operation: "set_system_wallpaper",
                detail: format!("系统静态壁纸仅支持 PNG/JPG/BMP 格式，当前为 .{ext}"),
            });
        }

        let canonical = fs::canonicalize(path).map_err(|err| DesktopError::Wallpaper {
            operation: "canonicalize",
            detail: err.to_string(),
        })?;
        let display = canonical.to_string_lossy();
        let cleaned = strip_verbatim_prefix(&display);
        let mut wide: Vec<u16> = cleaned.encode_utf16().collect();
        wide.push(0);

        // SAFETY: `wide` is a valid null-terminated UTF-16 string living for the call.
        unsafe {
            SystemParametersInfoW(
                SPI_SETDESKWALLPAPER,
                0,
                Some(wide.as_ptr().cast_mut().cast::<c_void>()),
                SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
            )
        }
        .map_err(|err| DesktopError::Win32 {
            operation: "SystemParametersInfoW(SPI_SETDESKWALLPAPER)",
            detail: err.to_string(),
        })?;

        tracing::info!(
            wallpaper = cleaned,
            "updated Windows system static wallpaper"
        );
        Ok(())
    }

    pub fn is_foreground_window_fullscreen(self_hwnd_raw: Option<isize>) -> bool {
        // SAFETY: Read-only inspection of the current foreground window and monitor bounds.
        unsafe {
            let fg = GetForegroundWindow();
            if fg.is_invalid() {
                return false;
            }
            if self_hwnd_raw == Some(fg.0 as isize) {
                return false;
            }
            if !IsWindowVisible(fg).as_bool() || IsIconic(fg).as_bool() {
                return false;
            }

            let mut class_buf = [0u16; 128];
            let len = GetClassNameW(fg, &mut class_buf);
            if len > 0 && is_ignored_shell_class_utf16(&class_buf[..len as usize]) {
                return false;
            }

            let mut win_rect = RECT::default();
            if GetWindowRect(fg, &raw mut win_rect).is_err() {
                return false;
            }

            let monitor = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
            if monitor.is_invalid() {
                return false;
            }
            let mut info = MONITORINFO {
                cbSize: std::mem::size_of::<MONITORINFO>() as u32,
                ..Default::default()
            };
            if !GetMonitorInfoW(monitor, &raw mut info).as_bool() {
                return false;
            }

            rect_covers_monitor(
                (win_rect.left, win_rect.top, win_rect.right, win_rect.bottom),
                (
                    info.rcMonitor.left,
                    info.rcMonitor.top,
                    info.rcMonitor.right,
                    info.rcMonitor.bottom,
                ),
            )
        }
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn tool_window_style_adds_toolwindow_and_clears_appwindow() {
            let input = WS_EX_APPWINDOW.0 as isize | WS_EX_NOREDIRECTIONBITMAP.0 as isize;
            let result = compute_tool_window_ex_style(input);
            assert_ne!(result & WS_EX_TOOLWINDOW.0 as isize, 0);
            assert_eq!(result & WS_EX_APPWINDOW.0 as isize, 0);
            assert_ne!(result & WS_EX_NOREDIRECTIONBITMAP.0 as isize, 0);
        }

        #[test]
        fn click_through_preserves_noredirectionbitmap_without_forcing_layered() {
            let input = WS_EX_NOREDIRECTIONBITMAP.0 as isize | WS_EX_TOOLWINDOW.0 as isize;
            let enabled = compute_click_through_ex_style(input, true);
            assert_ne!(enabled & WS_EX_TRANSPARENT.0 as isize, 0);
            assert_eq!(enabled & WS_EX_LAYERED.0 as isize, 0);

            let disabled = compute_click_through_ex_style(enabled, false);
            assert_eq!(disabled & WS_EX_TRANSPARENT.0 as isize, 0);
            assert_ne!(disabled & WS_EX_TOOLWINDOW.0 as isize, 0);
        }

        #[test]
        fn click_through_adds_layered_when_no_redirection_bitmap_flag() {
            let input = WS_EX_TOOLWINDOW.0 as isize;
            let enabled = compute_click_through_ex_style(input, true);
            assert_ne!(enabled & WS_EX_TRANSPARENT.0 as isize, 0);
            assert_ne!(enabled & WS_EX_LAYERED.0 as isize, 0);
        }

        #[test]
        fn minimize_syscommand_is_detected_ignoring_low_nibble() {
            assert!(should_block_syscommand(SC_MINIMIZE as usize));
            assert!(should_block_syscommand((SC_MINIMIZE as usize) | 0x0002));
            assert!(!should_block_syscommand(0xF010)); // SC_MOVE
        }
    }
}

#[cfg(not(windows))]
mod platform {
    use std::path::Path;
    use tauri::WebviewWindow;

    use crate::error::DesktopError;

    pub fn attach_desktop_bottom(_window: &WebviewWindow) -> Result<(), DesktopError> {
        tracing::warn!("win_desktop integration is Windows-only; skipping on current target");
        Ok(())
    }

    pub fn reapply_desktop_bottom(_window: &WebviewWindow) -> Result<(), DesktopError> {
        Ok(())
    }

    pub fn set_click_through(_window: &WebviewWindow, _enabled: bool) -> Result<(), DesktopError> {
        Ok(())
    }

    pub fn main_window_hwnd_raw(_window: &WebviewWindow) -> Option<isize> {
        None
    }

    pub fn set_system_wallpaper(_path: &Path) -> Result<(), DesktopError> {
        Err(DesktopError::Wallpaper {
            operation: "set_system_wallpaper",
            detail: "仅 Windows 平台支持系统壁纸同步".to_owned(),
        })
    }

    pub fn is_foreground_window_fullscreen(_self_hwnd_raw: Option<isize>) -> bool {
        false
    }
}

/// Attaches the CozyDesk main window to the Windows desktop-bottom layer.
pub fn attach_desktop_bottom(window: &WebviewWindow) -> Result<(), DesktopError> {
    platform::attach_desktop_bottom(window)
}

/// Re-applies desktop ownership, primary work-area geometry, and `HWND_BOTTOM` z-order.
pub fn reapply_desktop_bottom(window: &WebviewWindow) -> Result<(), DesktopError> {
    platform::reapply_desktop_bottom(window)
}

/// Switches `WS_EX_TRANSPARENT` click-through mode on the main window.
pub fn set_click_through(window: &WebviewWindow, enabled: bool) -> Result<(), DesktopError> {
    platform::set_click_through(window, enabled)
}

/// Returns the raw integer value of the main window `HWND` for cross-thread comparisons.
pub fn main_window_hwnd_raw(window: &WebviewWindow) -> Option<isize> {
    platform::main_window_hwnd_raw(window)
}

/// Replaces the Windows desktop static wallpaper using `SystemParametersInfoW`.
pub fn set_system_wallpaper(path: &Path) -> Result<(), DesktopError> {
    platform::set_system_wallpaper(path)
}

/// Detects whether a non-shell foreground window currently covers its monitor.
pub fn is_foreground_window_fullscreen(self_hwnd_raw: Option<isize>) -> bool {
    platform::is_foreground_window_fullscreen(self_hwnd_raw)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_verbatim_windows_prefix() {
        assert_eq!(
            strip_verbatim_prefix(r"\\?\C:\Users\test\wall.png"),
            r"C:\Users\test\wall.png"
        );
        assert_eq!(
            strip_verbatim_prefix(r"C:\Users\test\wall.png"),
            r"C:\Users\test\wall.png"
        );
    }

    #[test]
    fn checks_supported_system_wallpaper_extensions() {
        assert!(is_supported_system_wallpaper_ext("png"));
        assert!(is_supported_system_wallpaper_ext("JPG"));
        assert!(is_supported_system_wallpaper_ext("jpeg"));
        assert!(is_supported_system_wallpaper_ext("bmp"));
        assert!(!is_supported_system_wallpaper_ext("webp"));
        assert!(!is_supported_system_wallpaper_ext("mp4"));
    }

    #[test]
    fn detects_monitor_covering_fullscreen_rects() {
        let mon = (0, 0, 2560, 1440);
        assert!(rect_covers_monitor((0, 0, 2560, 1440), mon));
        assert!(rect_covers_monitor((1, 0, 2559, 1440), mon));
        assert!(!rect_covers_monitor((0, 0, 2560, 1392), mon)); // work-area with taskbar
        assert!(!rect_covers_monitor((100, 100, 1920, 1080), mon));
    }

    #[test]
    fn ignores_desktop_shell_classes() {
        assert!(is_ignored_shell_class("Progman"));
        assert!(is_ignored_shell_class("WorkerW"));
        assert!(is_ignored_shell_class("Shell_TrayWnd"));
        assert!(!is_ignored_shell_class("Chrome_WidgetWin_1"));
    }

    #[test]
    fn ignores_desktop_shell_classes_utf16_without_alloc() {
        let progman: Vec<u16> = "Progman".encode_utf16().collect();
        let workerw: Vec<u16> = "WorkerW".encode_utf16().collect();
        let tray: Vec<u16> = "Shell_TrayWnd".encode_utf16().collect();
        let sec_tray: Vec<u16> = "Shell_SecondaryTrayWnd".encode_utf16().collect();
        let chrome: Vec<u16> = "Chrome_WidgetWin_1".encode_utf16().collect();
        assert!(is_ignored_shell_class_utf16(&progman));
        assert!(is_ignored_shell_class_utf16(&workerw));
        assert!(is_ignored_shell_class_utf16(&tray));
        assert!(is_ignored_shell_class_utf16(&sec_tray));
        assert!(!is_ignored_shell_class_utf16(&chrome));
    }
}
