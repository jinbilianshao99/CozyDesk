#Requires -Version 7.4
# Run against the Tauri release binary in a disposable profile, on Windows only.
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$exe = (Resolve-Path -LiteralPath (Join-Path $project 'src-tauri/target/release/cozydesk.exe')).Path
if ((Get-Item -LiteralPath $exe).VersionInfo.ProductVersion -ne
    (Get-Content -LiteralPath (Join-Path $project 'package.json') -Raw | ConvertFrom-Json).version) {
    throw 'Build the current version using npm run tauri build first.'
}

# An owned tool window is not returned by Process.MainWindowHandle. Only send
# WM_CLOSE to this test process, with the exact main window title.
if (-not ('CozySmokeWindow' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class CozySmokeWindow {
    private delegate bool Callback(IntPtr hwnd, IntPtr param);
    [DllImport("user32.dll")] private static extern bool EnumWindows(Callback callback, IntPtr param);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hwnd, StringBuilder title, int count);
    [DllImport("user32.dll")] private static extern bool PostMessageW(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    public static bool Close(uint pid) {
        bool sent = false;
        EnumWindows((hwnd, arg) => {
            uint owner;
            GetWindowThreadProcessId(hwnd, out owner);
            if (owner != pid) return true;
            var title = new StringBuilder(64);
            GetWindowText(hwnd, title, title.Capacity);
            if (title.ToString() != "CozyDesk") return true;
            sent = PostMessageW(hwnd, 0x0010, IntPtr.Zero, IntPtr.Zero);
            return false;
        }, IntPtr.Zero);
        return sent;
    }
}
'@
}

$profileRoot = Join-Path $project ('src-tauri/target/smoke-' + [guid]::NewGuid().ToString('N'))
$dataDir = Join-Path $profileRoot 'CozyDesk'
$null = New-Item -ItemType Directory -Path $dataDir
$store = Join-Path $dataDir 'store.json'
$checkpoint = Join-Path $dataDir 'store.last-good.json'
$environment = @{
    APPDATA = $profileRoot
    LOCALAPPDATA = $profileRoot
    WEBVIEW2_USER_DATA_FOLDER = Join-Path $profileRoot 'WebView'
}
$layouts = @{}
foreach ($id in 'calendar','todo','memo','progress','countdown','pomodoro','schedule') {
    $layouts[$id] = @{ x = 32; y = 96; w = 400; h = 350; visible = $false; opacity = 1 }
}
$fixture = @{
    version = 1; plans = @(); todos = @(); countdowns = @(); calendarCheckIns = @{}
    memos = @(@{ id = 'm'; title = 'smoke'; content = 'isolated'; theme = 'cream'; updatedAt = 1 })
    activeMemoId = 'm'; onboardingCompleted = $true; layouts = $layouts
    wallpaper = @{
        mode = 'transparent'; spanMonitors = $true; autoInk = $true
        plan = @{ mode = 'off'; favorites = @('preset:warm-winter','preset:spring-sakura') }
    }
    quote = @{ hidden = $true }
    careReminders = @{
        intervals = @{ stretch = 60; water = 45; eyes = 20 }
        start = '09:00'; end = '18:00'; weekdays = $true
        pausedUntil = [DateTimeOffset]::Now.AddMinutes(30).ToUnixTimeMilliseconds()
    }
    pomodoro = @{
        focusMinutes = 25; breakMinutes = 5; completedSessions = 4
        timer = @{ phase = 'focus'; remainingMs = 1500000; endsAt = [DateTimeOffset]::Now.AddMinutes(-5).ToUnixTimeMilliseconds() }
    }
    scheduleItems = @(@{ id = 's'; title = 'smoke'; date = '2028-02-29'; startTime = '10:00'; color = 'pink'; done = $false })
    shortcuts = @{ enabled = $false; bindings = @{} }
}
$fixture | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $store -Encoding utf8NoBOM

function Start-CozySmokeProcess {
    Start-Process -FilePath $exe -Environment $environment -WindowStyle Hidden -PassThru
}

foreach ($scenario in 'normal', 'recovery') {
    if ($scenario -eq 'recovery') {
        Set-Content -LiteralPath $store -Value '{broken' -Encoding utf8NoBOM
    }
    $process = Start-CozySmokeProcess
    $other = $null
    try {
        # Allow a cold WebView2 profile to initialize before requesting exit.
        Start-Sleep -Seconds 12
        if ($process.HasExited) { throw "Premature exit in $scenario" }
        if ($scenario -eq 'normal') {
            $other = Start-CozySmokeProcess
            if (!$other.WaitForExit(5000) -or $other.ExitCode -ne 0 -or $process.HasExited) {
                throw 'Second launch did not leave only the original instance running'
            }
        }
        if (![CozySmokeWindow]::Close($process.Id)) { throw 'Main window missing' }
        if (!$process.WaitForExit(15000) -or $process.ExitCode -ne 0) {
            throw "Failed to exit in $scenario"
        }
        foreach ($path in $store, $checkpoint) {
            $journal = Get-Content -Raw -LiteralPath $path | ConvertFrom-Json
            if ($journal.memos[0].content -ne 'isolated') { throw "Bad journal in $scenario" }
            if ($journal.careReminders.intervals.water -ne 45 -or
                $journal.careReminders.pausedUntil -ne $fixture.careReminders.pausedUntil -or
                $journal.pomodoro.completedSessions -ne 5 -or $journal.pomodoro.timer.phase -ne 'break' -or
                $null -ne $journal.pomodoro.timer.endsAt) {
                throw "Lost reminder settings or incorrectly replayed a completed timer in $scenario"
            }
            if (!$journal.wallpaper.spanMonitors -or $journal.wallpaper.plan.favorites.Count -ne 2 -or
                $journal.scheduleItems[0].date -ne '2028-02-29') {
                throw "Wallpaper settings or schedule lost in $scenario"
            }
        }
        if ($scenario -eq 'recovery') {
            $bak = @(Get-ChildItem -LiteralPath $dataDir -Filter 'store.json.corrupt.*.bak')
            if ($bak.Count -ne 1 -or (Get-Content -LiteralPath $bak[0].FullName) -ne '{broken') {
                throw "Expected exactly one intact quarantined file, found $($bak.Count) in $dataDir"
            }
        }
        Write-Output "Passed $scenario"
    } finally {
        foreach ($child in $process, $other) {
            if ($null -ne $child -and !$child.HasExited) { $child.Kill() }
        }
    }
}
Write-Output "Test data: $profileRoot"
