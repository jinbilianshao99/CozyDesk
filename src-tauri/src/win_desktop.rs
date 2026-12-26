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

/// Converts a target screen rectangle `(left, top, right, bottom)` into child
/// `(x, y, width, height)` coordinates relative to a parent window's screen rect.
#[cfg_attr(not(windows), allow(dead_code))]
pub(crate) fn compute_child_rect_in_parent(
    target: (i32, i32, i32, i32),
    parent: (i32, i32, i32, i32),
) -> (i32, i32, i32, i32) {
    (
        target.0 - parent.0,
        target.1 - parent.1,
        (target.2 - target.0).max(1),
        (target.3 - target.1).max(1),
    )
}

// The desktop host already represents the virtual desktop on a spanning shell.
// Keeping the origin relative to its parent handles monitors left of the primary.
#[cfg(any(windows, test))]
fn wallpaper_bounds(
    primary: (i32, i32, i32, i32),
    host: (i32, i32, i32, i32),
    span: bool,
) -> (i32, i32, i32, i32) {
    let target = if span && host.2 > host.0 && host.3 > host.1 {
        host
    } else {
        primary
    };
    compute_child_rect_in_parent(target, host)
}

#[cfg(windows)]
pub fn set_wallpaper_span(span: bool) {
    platform::set_wallpaper_span(span);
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
    use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
    use std::time::Duration;

    use tauri::WebviewWindow;
    use windows::Win32::Foundation::{BOOL, COLORREF, HWND, LPARAM, LRESULT, POINT, RECT, WPARAM};
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, InvalidateRect, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTOPRIMARY,
        MONITORINFO, MonitorFromPoint, MonitorFromWindow,
    };
    use windows::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
    use windows::Win32::UI::WindowsAndMessaging::{
        EnumWindows, FindWindowExW, FindWindowW, GWL_EXSTYLE, GWL_STYLE, GWLP_HWNDPARENT,
        GetClassNameW, GetCursorPos, GetForegroundWindow, GetWindowLongPtrW, GetWindowRect,
        HWND_BOTTOM, HWND_TOP, IsIconic, IsWindowVisible, LWA_ALPHA, SC_MINIMIZE, SMTO_NORMAL,
        SPI_GETWORKAREA, SPI_SETDESKWALLPAPER, SPI_SETWORKAREA, SPIF_SENDCHANGE,
        SPIF_UPDATEINIFILE, SW_HIDE, SW_SHOWNA, SWP_FRAMECHANGED, SWP_HIDEWINDOW, SWP_NOACTIVATE,
        SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SWP_SHOWWINDOW, SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS,
        SendMessageTimeoutW, SetLayeredWindowAttributes, SetParent, SetWindowLongPtrW,
        SetWindowPos, ShowWindow, SystemParametersInfoW, WINDOWPOS, WM_DISPLAYCHANGE, WM_NCDESTROY,
        WM_SETTINGCHANGE, WM_SYSCOMMAND, WM_WINDOWPOSCHANGING, WS_CAPTION, WS_CHILD,
        WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_NOREDIRECTIONBITMAP,
        WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT, WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU,
        WS_THICKFRAME,
    };
    use windows::core::w;

    use super::{
        is_ignored_shell_class_utf16, is_supported_system_wallpaper_ext, rect_covers_monitor,
        strip_verbatim_prefix, wallpaper_bounds,
    };
    use crate::error::DesktopError;

    const DESKTOP_SUBCLASS_ID: usize = 0xC021_DE5C;
    const WM_SPAWN_WORKER: u32 = 0x052C;

    static SPAN_WALLPAPER: AtomicBool = AtomicBool::new(false);
    static WALLPAPER_HWND: AtomicIsize = AtomicIsize::new(0);
    static WALLPAPER_PARENT_HWND: AtomicIsize = AtomicIsize::new(0);

    #[derive(Debug, Clone, Copy)]
    enum WallpaperHost {
        /// Windows 10 / Windows 11 <=23H2: sibling top-level `WorkerW` behind `SHELLDLL_DefView`.
        ClassicWorkerW { workerw: HWND },
        /// Windows 11 24H2+: `SHELLDLL_DefView` and background `WorkerW` are children of `Progman`.
        RaisedDesktop { progman: HWND, def_view: HWND },
    }

    impl WallpaperHost {
        fn parent_hwnd(self) -> HWND {
            match self {
                Self::ClassicWorkerW { workerw } => workerw,
                Self::RaisedDesktop { progman, .. } => progman,
            }
        }
    }

    /// Computes updated `GWL_STYLE` for the embedded wallpaper child window.
    pub(crate) fn compute_wallpaper_style(current: isize) -> isize {
        let strip = WS_POPUP.0
            | WS_CAPTION.0
            | WS_THICKFRAME.0
            | WS_MINIMIZEBOX.0
            | WS_MAXIMIZEBOX.0
            | WS_SYSMENU.0;
        (current & !(strip as isize)) | (WS_CHILD.0 as isize)
    }

    /// Computes updated `GWL_EXSTYLE` for the embedded wallpaper child window.
    pub(crate) fn compute_wallpaper_ex_style(current: isize, needs_layered: bool) -> isize {
        let mut next = (current
            | WS_EX_TOOLWINDOW.0 as isize
            | WS_EX_NOACTIVATE.0 as isize
            | WS_EX_TRANSPARENT.0 as isize)
            & !(WS_EX_APPWINDOW.0 as isize);
        if needs_layered {
            next |= WS_EX_LAYERED.0 as isize;
        }
        next
    }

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
                reapply_attached_wallpaper_bounds();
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

    fn primary_monitor_rect() -> Result<RECT, DesktopError> {
        // SAFETY: Queries the primary monitor bounds using a read-only GDI call.
        let monitor = unsafe { MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY) };
        if monitor.is_invalid() {
            return Err(DesktopError::Win32 {
                operation: "MonitorFromPoint(primary)",
                detail: "MonitorFromPoint returned invalid HMONITOR".to_owned(),
            });
        }
        let mut info = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        // SAFETY: `info` is initialized with `cbSize` and outlives the synchronous call.
        if !unsafe { GetMonitorInfoW(monitor, &raw mut info) }.as_bool() {
            return Err(DesktopError::Win32 {
                operation: "GetMonitorInfoW(primary)",
                detail: "GetMonitorInfoW returned FALSE".to_owned(),
            });
        }
        Ok(info.rcMonitor)
    }

    fn probe_wallpaper_host(progman: HWND) -> Option<WallpaperHost> {
        // 1. Check Windows 11 24H2+ Raised Desktop where both SHELLDLL_DefView and WorkerW
        //    are direct child windows of Progman.
        // SAFETY: Read-only child window lookups on Progman.
        let progman_def_view =
            unsafe { FindWindowExW(progman, None, w!("SHELLDLL_DefView"), None) }
                .ok()
                .filter(|h| !h.is_invalid());
        let progman_workerw = unsafe { FindWindowExW(progman, None, w!("WorkerW"), None) }
            .ok()
            .filter(|h| !h.is_invalid());
        if let (Some(def_view), Some(_workerw)) = (progman_def_view, progman_workerw) {
            return Some(WallpaperHost::RaisedDesktop { progman, def_view });
        }

        // 2. Classic WorkerW (Windows 10 / Windows 11 <=23H2): locate the top-level window
        //    containing SHELLDLL_DefView, then pick the sibling WorkerW immediately after it.
        let mut search = ShellOwnerSearch { owner: None };
        let lparam = LPARAM((&raw mut search) as isize);
        // SAFETY: `search` outlives the synchronous `EnumWindows` callback.
        let _ = unsafe { EnumWindows(Some(enum_windows_find_shell_host), lparam) };
        if let Some(shell_host) = search.owner {
            // SAFETY: Looks up the next sibling top-level `WorkerW` after `shell_host`.
            if let Ok(workerw) = unsafe { FindWindowExW(None, shell_host, w!("WorkerW"), None) }
                && !workerw.is_invalid()
            {
                return Some(WallpaperHost::ClassicWorkerW { workerw });
            }
        }

        None
    }

    fn find_wallpaper_host() -> Option<WallpaperHost> {
        // SAFETY: Read-only lookup for the top-level `Progman` desktop shell window.
        let progman = unsafe { FindWindowW(w!("Progman"), None) }
            .ok()
            .filter(|h| !h.is_invalid())?;

        // Trigger Explorer to spawn the background WorkerW layer beneath desktop icons.
        let mut result: usize = 0;
        // SAFETY: Standard undocumented `0x052C` trigger used by live wallpaper hosts.
        let _ = unsafe {
            SendMessageTimeoutW(
                progman,
                WM_SPAWN_WORKER,
                WPARAM(0xD),
                LPARAM(0x1),
                SMTO_NORMAL,
                1000,
                Some(&raw mut result),
            )
        };

        if let Some(host) = probe_wallpaper_host(progman) {
            return Some(host);
        }

        // Fallback trigger with zero arguments for older Windows 10 Explorer builds.
        let _ = unsafe {
            SendMessageTimeoutW(
                progman,
                WM_SPAWN_WORKER,
                WPARAM(0),
                LPARAM(0),
                SMTO_NORMAL,
                1000,
                Some(&raw mut result),
            )
        };
        std::thread::sleep(Duration::from_millis(50));

        probe_wallpaper_host(progman)
    }

    pub(super) fn set_wallpaper_span(span: bool) {
        if SPAN_WALLPAPER.swap(span, Ordering::Relaxed) != span {
            reapply_attached_wallpaper_bounds();
        }
    }

    fn reapply_attached_wallpaper_bounds() {
        let wp_raw = WALLPAPER_HWND.load(Ordering::Relaxed);
        let parent_raw = WALLPAPER_PARENT_HWND.load(Ordering::Relaxed);
        if wp_raw == 0 || parent_raw == 0 {
            return;
        }
        let wp_hwnd = HWND(wp_raw as *mut c_void);
        let parent_hwnd = HWND(parent_raw as *mut c_void);

        let Ok(mon) = primary_monitor_rect() else {
            return;
        };
        let mut parent_rect = RECT::default();
        // SAFETY: Reads the screen bounds of the recorded WorkerW/Progman parent.
        if unsafe { GetWindowRect(parent_hwnd, &raw mut parent_rect) }.is_err() {
            return;
        }
        let (x, y, w, h) = wallpaper_bounds(
            (mon.left, mon.top, mon.right, mon.bottom),
            (
                parent_rect.left,
                parent_rect.top,
                parent_rect.right,
                parent_rect.bottom,
            ),
            SPAN_WALLPAPER.load(Ordering::Relaxed),
        );
        // SAFETY: Resizes our attached wallpaper window without altering z-order or focus.
        let _ = unsafe {
            SetWindowPos(
                wp_hwnd,
                HWND::default(),
                x,
                y,
                w,
                h,
                SWP_NOZORDER | SWP_NOACTIVATE,
            )
        };
    }

    /// Embeds the dedicated `wallpaper` HWND directly beneath `SHELLDLL_DefView`
    /// desktop icons using classic `WorkerW` (Win10/Win11 <=23H2) or `Progman`
    /// child layering (Win11 24H2+).
    pub fn attach_to_workerw(hwnd: HWND, initially_visible: bool) -> Result<bool, DesktopError> {
        let Some(host) = find_wallpaper_host() else {
            tracing::warn!(
                "WorkerW wallpaper host not found (check Windows visual effects: 'Animate controls and elements inside windows'); falling back to single-window mode"
            );
            // SAFETY: Keeps our own unattached wallpaper window hidden.
            let _ = unsafe { ShowWindow(hwnd, SW_HIDE) };
            WALLPAPER_HWND.store(0, Ordering::Relaxed);
            WALLPAPER_PARENT_HWND.store(0, Ordering::Relaxed);
            return Ok(false);
        };

        let parent = host.parent_hwnd();
        let mon = primary_monitor_rect()?;
        let mut parent_rect = RECT::default();
        // SAFETY: Queries the host window's screen coordinates to align the child rect.
        unsafe { GetWindowRect(parent, &raw mut parent_rect) }.map_err(|err| {
            DesktopError::Win32 {
                operation: "GetWindowRect(wallpaper_host)",
                detail: err.to_string(),
            }
        })?;
        let (x, y, w, h) = wallpaper_bounds(
            (mon.left, mon.top, mon.right, mon.bottom),
            (
                parent_rect.left,
                parent_rect.top,
                parent_rect.right,
                parent_rect.bottom,
            ),
            SPAN_WALLPAPER.load(Ordering::Relaxed),
        );

        let needs_layered = matches!(host, WallpaperHost::RaisedDesktop { .. });
        // SAFETY: Updates style bits on our own wallpaper window before reparenting.
        let current_style = unsafe { GetWindowLongPtrW(hwnd, GWL_STYLE) };
        let next_style = compute_wallpaper_style(current_style);
        let current_ex = unsafe { GetWindowLongPtrW(hwnd, GWL_EXSTYLE) };
        let next_ex = compute_wallpaper_ex_style(current_ex, needs_layered);

        unsafe {
            SetWindowLongPtrW(hwnd, GWL_STYLE, next_style);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next_ex);
        }

        let vis_flag = if initially_visible {
            SWP_SHOWWINDOW
        } else {
            SWP_HIDEWINDOW
        };

        match host {
            WallpaperHost::RaisedDesktop { progman, def_view } => {
                // SAFETY: `WS_EX_LAYERED` is set above; alpha 255 keeps hardware composition smooth.
                let _ = unsafe { SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA) };
                let _ = unsafe { SetParent(hwnd, progman) };
                unsafe {
                    SetWindowPos(
                        hwnd,
                        def_view,
                        x,
                        y,
                        w,
                        h,
                        vis_flag | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                    )
                }
                .map_err(|err| DesktopError::Win32 {
                    operation: "SetWindowPos(wallpaper_raised)",
                    detail: err.to_string(),
                })?;
                tracing::info!(
                    hwnd = ?hwnd.0,
                    progman = ?progman.0,
                    def_view = ?def_view.0,
                    x,
                    y,
                    w,
                    h,
                    initially_visible,
                    "attached wallpaper window to Progman beneath SHELLDLL_DefView (Win11 24H2+)"
                );
            }
            WallpaperHost::ClassicWorkerW { workerw } => {
                // SAFETY: Reparents our wallpaper window into the sibling WorkerW behind icons.
                let _ = unsafe { SetParent(hwnd, workerw) };
                unsafe {
                    SetWindowPos(
                        hwnd,
                        HWND_TOP,
                        x,
                        y,
                        w,
                        h,
                        vis_flag | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                    )
                }
                .map_err(|err| DesktopError::Win32 {
                    operation: "SetWindowPos(wallpaper_workerw)",
                    detail: err.to_string(),
                })?;
                tracing::info!(
                    hwnd = ?hwnd.0,
                    workerw = ?workerw.0,
                    x,
                    y,
                    w,
                    h,
                    initially_visible,
                    "attached wallpaper window to classic WorkerW behind desktop icons"
                );
            }
        }

        WALLPAPER_HWND.store(hwnd.0 as isize, Ordering::Relaxed);
        WALLPAPER_PARENT_HWND.store(parent.0 as isize, Ordering::Relaxed);
        Ok(true)
    }

    pub fn attach_wallpaper_layer(
        window: &WebviewWindow,
        initially_visible: bool,
    ) -> Result<bool, DesktopError> {
        let hwnd = extract_hwnd(window)?;
        attach_to_workerw(hwnd, initially_visible)
    }

    pub fn set_wallpaper_visible(
        window: &WebviewWindow,
        visible: bool,
    ) -> Result<(), DesktopError> {
        let hwnd = extract_hwnd(window)?;
        // SAFETY: Toggles visibility of our own wallpaper window without stealing focus.
        let _ = unsafe { ShowWindow(hwnd, if visible { SW_SHOWNA } else { SW_HIDE }) };
        if !visible {
            let parent_raw = WALLPAPER_PARENT_HWND.load(Ordering::Relaxed);
            if parent_raw != 0 {
                let parent = HWND(parent_raw as *mut c_void);
                // SAFETY: Requests Explorer to repaint the native static wallpaper underneath.
                let _ = unsafe { InvalidateRect(parent, None, BOOL(1)) };
            }
        }
        Ok(())
    }

    pub fn detach_wallpaper_layer(window: &WebviewWindow) {
        let Ok(hwnd) = extract_hwnd(window) else {
            return;
        };
        let parent_raw = WALLPAPER_PARENT_HWND.swap(0, Ordering::Relaxed);
        WALLPAPER_HWND.store(0, Ordering::Relaxed);
        // SAFETY: Hides and detaches our wallpaper child window cleanly on exit.
        let _ = unsafe { ShowWindow(hwnd, SW_HIDE) };
        let _ = unsafe { SetParent(hwnd, HWND::default()) };
        if parent_raw != 0 {
            let parent = HWND(parent_raw as *mut c_void);
            let _ = unsafe { InvalidateRect(parent, None, BOOL(1)) };
        }
    }

    pub fn cursor_screen_pos() -> Option<(i32, i32)> {
        let mut pt = POINT::default();
        // SAFETY: Queries current cursor position in screen coordinates.
        unsafe { GetCursorPos(&raw mut pt) }.ok()?;
        Some((pt.x, pt.y))
    }

    pub fn window_top_left(window_hwnd_raw: isize) -> Option<(i32, i32)> {
        let hwnd = HWND(window_hwnd_raw as *mut c_void);
        let mut rect = RECT::default();
        // SAFETY: Reads the window's screen bounding rectangle.
        unsafe { GetWindowRect(hwnd, &raw mut rect) }.ok()?;
        Some((rect.left, rect.top))
    }

    pub fn cursor_pos_relative_to_window(window_hwnd_raw: isize) -> Option<(i32, i32)> {
        let (cx, cy) = cursor_screen_pos()?;
        let (left, top) = window_top_left(window_hwnd_raw)?;
        Some((cx - left, cy - top))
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
        if next_ex_style == current_ex_style {
            return Ok(());
        }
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

        tracing::debug!(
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

        #[test]
        fn wallpaper_style_sets_child_and_strips_chrome() {
            let input = (WS_POPUP.0 | WS_CAPTION.0 | WS_THICKFRAME.0 | WS_SYSMENU.0) as isize;
            let result = compute_wallpaper_style(input);
            assert_ne!(result & WS_CHILD.0 as isize, 0);
            assert_eq!(result & WS_POPUP.0 as isize, 0);
            assert_eq!(result & WS_CAPTION.0 as isize, 0);
            assert_eq!(result & WS_THICKFRAME.0 as isize, 0);
            assert_eq!(result & WS_SYSMENU.0 as isize, 0);
        }

        #[test]
        fn wallpaper_ex_style_sets_tool_noactivate_transparent_and_optional_layered() {
            let input = WS_EX_APPWINDOW.0 as isize;
            let classic = compute_wallpaper_ex_style(input, false);
            assert_ne!(classic & WS_EX_TOOLWINDOW.0 as isize, 0);
            assert_ne!(classic & WS_EX_NOACTIVATE.0 as isize, 0);
            assert_ne!(classic & WS_EX_TRANSPARENT.0 as isize, 0);
            assert_eq!(classic & WS_EX_APPWINDOW.0 as isize, 0);
            assert_eq!(classic & WS_EX_LAYERED.0 as isize, 0);

            let raised = compute_wallpaper_ex_style(input, true);
            assert_ne!(raised & WS_EX_LAYERED.0 as isize, 0);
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

    pub fn attach_wallpaper_layer(
        window: &WebviewWindow,
        _initially_visible: bool,
    ) -> Result<bool, DesktopError> {
        let _ = window.hide();
        Ok(false)
    }

    pub fn set_wallpaper_visible(
        _window: &WebviewWindow,
        _visible: bool,
    ) -> Result<(), DesktopError> {
        Ok(())
    }

    pub fn detach_wallpaper_layer(_window: &WebviewWindow) {}

    pub fn cursor_screen_pos() -> Option<(i32, i32)> {
        None
    }

    pub fn window_top_left(_window_hwnd_raw: isize) -> Option<(i32, i32)> {
        None
    }

    pub fn cursor_pos_relative_to_window(_window_hwnd_raw: isize) -> Option<(i32, i32)> {
        None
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

/// Embeds the dedicated `wallpaper` window behind desktop icons (`WorkerW` / `Progman`).
pub fn attach_wallpaper_layer(
    window: &WebviewWindow,
    initially_visible: bool,
) -> Result<bool, DesktopError> {
    platform::attach_wallpaper_layer(window, initially_visible)
}

/// Shows or hides the embedded `wallpaper` window and repaints the parent when hiding.
pub fn set_wallpaper_visible(window: &WebviewWindow, visible: bool) -> Result<(), DesktopError> {
    platform::set_wallpaper_visible(window, visible)
}

/// Detaches and hides the `wallpaper` window cleanly on exit.
pub fn detach_wallpaper_layer(window: &WebviewWindow) {
    platform::detach_wallpaper_layer(window);
}

/// Returns the current cursor position in screen coordinates.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn cursor_screen_pos() -> Option<(i32, i32)> {
    platform::cursor_screen_pos()
}

/// Returns the window's top-left screen corner `(left, top)`.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn window_top_left(window_hwnd_raw: isize) -> Option<(i32, i32)> {
    platform::window_top_left(window_hwnd_raw)
}

/// Returns the cursor position relative to the window's top-left screen corner.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn cursor_pos_relative_to_window(window_hwnd_raw: isize) -> Option<(i32, i32)> {
    platform::cursor_pos_relative_to_window(window_hwnd_raw)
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

    #[test]
    fn wallpaper_spans_negative_desktop_and_returns_to_primary() {
        let primary = (0, 0, 1920, 1080);
        let host = (-1280, -400, 1920, 1080);
        assert_eq!(wallpaper_bounds(primary, host, true), (0, 0, 3200, 1480));
        assert_eq!(
            wallpaper_bounds(primary, host, false),
            (1280, 400, 1920, 1080)
        );
        assert_eq!(wallpaper_bounds(primary, primary, true), (0, 0, 1920, 1080));
    }

    #[test]
    fn computes_child_rect_for_single_and_negative_offset_monitors() {
        assert_eq!(
            compute_child_rect_in_parent((0, 0, 1920, 1080), (0, 0, 1920, 1080)),
            (0, 0, 1920, 1080)
        );
        // Primary monitor at (0,0) inside a spanned virtual WorkerW starting at (-1920, 0).
        assert_eq!(
            compute_child_rect_in_parent((0, 0, 2560, 1440), (-1920, 0, 2560, 1440)),
            (1920, 0, 2560, 1440)
        );
        // Degenerate rects clamp width/height to >= 1.
        assert_eq!(
            compute_child_rect_in_parent((10, 20, 10, 15), (0, 0, 100, 100)),
            (10, 20, 1, 1)
        );
    }
}
