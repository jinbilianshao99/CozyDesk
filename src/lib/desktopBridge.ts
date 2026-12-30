import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";

export interface DesktopModeState {
  clickThrough: boolean;
  layoutLocked: boolean;
  particlesEnabled: boolean;
  wallpaperBehindIcons: boolean;
  widgetsHidden: boolean;
}

export interface HistoryBackupEntry {
  fileName: string;
  date: string;
  sizeBytes: number;
  modifiedAtMs: number;
  todoCount: number;
  memoCount: number;
  planCount: number;
}

export interface ShortcutConfig {
  enabled: boolean;
  bindings: Record<string, string>;
}

export interface ShortcutConflict {
  action: string;
  shortcut: string;
  reason: string;
}

export interface ShortcutApplyResult {
  registered: string[];
  conflicts: ShortcutConflict[];
}

export interface InteractiveRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FullscreenStatePayload {
  isFullscreen: boolean;
}

export interface ImportedWallpaper {
  path: string;
  fileName: string;
  kind: "image" | "video";
  canSyncSystem: boolean;
}

export interface BuiltinWallpaper {
  id: string;
  name: string;
  path: string;
  type: "static" | "video";
  fileName: string;
  canSyncSystem: boolean;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  releaseTitle: string;
  releaseNotes: string;
  publishedAt: string | null;
  releaseUrl: string;
  assetName: string | null;
  assetUrl: string | null;
  assetSize: number | null;
  assetSha256: string | null;
  source: string;
}

export interface UpdateDownloadProgress {
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
  speedBytesPerSec: number;
  status: "downloading" | "verifying" | "ready" | "cancelled" | "error";
}

export interface DownloadedUpdateInfo {
  version: string;
  fileName: string;
  filePath: string;
  size: number;
  sha256: string;
  verified: boolean;
}

const EVENT_DESKTOP_STATE_CHANGED = "desktop-state-changed";
const EVENT_FULLSCREEN_STATE_CHANGED = "fullscreen-state-changed";
const EVENT_OPEN_SETTINGS = "open-settings-panel";
const EVENT_OPEN_GUIDE = "open-guide-panel";
const EVENT_OPEN_UPDATES = "open-updates-panel";
const EVENT_WALLPAPER_CHANGED = "wallpaper-changed";
const EVENT_SHORTCUT_ACTION = "shortcut-action";
const EVENT_UPDATE_DOWNLOAD_PROGRESS = "update-download-progress";
const BROWSER_STORE_KEY = "cozydesk_store_v1";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function toAssetUrl(filePath: string): string {
  if (!isTauriRuntime()) {
    return filePath;
  }
  return convertFileSrc(filePath);
}

export async function fetchDesktopState(): Promise<DesktopModeState> {
  if (!isTauriRuntime()) {
    return {
      clickThrough: false,
      layoutLocked: true,
      particlesEnabled: true,
      wallpaperBehindIcons: false,
      widgetsHidden: false,
    };
  }
  return invoke<DesktopModeState>("get_desktop_state");
}

export async function fetchFullscreenState(): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  return invoke<boolean>("get_fullscreen_state");
}

export async function fetchWallpaperState<T>(): Promise<T | null> {
  if (!isTauriRuntime()) {
    return null;
  }
  return invoke<T | null>("get_wallpaper_state");
}

export async function syncNativeWallpaperState<T>(wallpaper: T): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke<void>("sync_wallpaper_state", { wallpaper });
}

export async function setNativeInteractiveRegions(
  fullInteractive: boolean,
  regions: InteractiveRect[],
): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke<void>("set_interactive_regions", { fullInteractive, regions });
}

export async function setNativeClickThrough(
  enabled: boolean,
): Promise<DesktopModeState> {
  if (!isTauriRuntime()) {
    return {
      clickThrough: enabled,
      layoutLocked: true,
      particlesEnabled: true,
      wallpaperBehindIcons: false,
      widgetsHidden: false,
    };
  }
  return invoke<DesktopModeState>("set_click_through", { enabled });
}

export async function setNativeLayoutLocked(
  locked: boolean,
): Promise<DesktopModeState> {
  if (!isTauriRuntime()) {
    return {
      clickThrough: false,
      layoutLocked: locked,
      particlesEnabled: true,
      wallpaperBehindIcons: false,
      widgetsHidden: false,
    };
  }
  return invoke<DesktopModeState>("set_layout_locked", { locked });
}

export async function setNativeParticlesEnabled(
  enabled: boolean,
): Promise<DesktopModeState> {
  if (!isTauriRuntime()) {
    return {
      clickThrough: false,
      layoutLocked: true,
      particlesEnabled: enabled,
      wallpaperBehindIcons: false,
      widgetsHidden: false,
    };
  }
  return invoke<DesktopModeState>("set_particles_enabled", { enabled });
}

export async function setNativeWidgetsHidden(
  hidden: boolean,
): Promise<DesktopModeState> {
  if (!isTauriRuntime()) {
    return {
      clickThrough: false,
      layoutLocked: true,
      particlesEnabled: true,
      wallpaperBehindIcons: false,
      widgetsHidden: hidden,
    };
  }
  return invoke<DesktopModeState>("set_widgets_hidden", { hidden });
}

export async function reapplyNativeDesktopBottom(): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke<void>("reapply_desktop_bottom");
}

export async function listBuiltinWallpapers(): Promise<BuiltinWallpaper[]> {
  if (!isTauriRuntime()) {
    return [];
  }
  return invoke<BuiltinWallpaper[]>("list_builtin_wallpapers");
}

export async function pickAndImportWallpaper(): Promise<ImportedWallpaper | null> {
  if (!isTauriRuntime()) {
    throw new Error("请在桌面客户端中导入本地壁纸文件");
  }
  return invoke<ImportedWallpaper | null>("pick_and_import_wallpaper");
}

export async function syncNativeSystemWallpaper(path: string): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }
  await invoke<void>("sync_system_wallpaper", { path });
}

export async function subscribeDesktopState(
  handler: (state: DesktopModeState) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<DesktopModeState>(EVENT_DESKTOP_STATE_CHANGED, (event) => {
    handler(event.payload);
  });
}

export async function subscribeFullscreenState(
  handler: (payload: FullscreenStatePayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<FullscreenStatePayload>(
    EVENT_FULLSCREEN_STATE_CHANGED,
    (event) => {
      handler(event.payload);
    },
  );
}

export async function subscribeOpenSettings(
  handler: () => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<void>(EVENT_OPEN_SETTINGS, () => {
    handler();
  });
}

export async function subscribeOpenGuide(
  handler: () => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<void>(EVENT_OPEN_GUIDE, () => {
    handler();
  });
}

export async function subscribeWallpaperChanged<T>(
  handler: (wallpaper: T) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<T>(EVENT_WALLPAPER_CHANGED, (event) => {
    handler(event.payload);
  });
}

export async function loadStoreData<T>(): Promise<T | null> {
  if (!isTauriRuntime()) {
    const raw = window.localStorage.getItem(BROWSER_STORE_KEY);
    if (raw === null) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("手账数据根节点必须是对象");
    }
    return value as T;
  }
  return invoke<T | null>("load_store");
}

export async function saveStoreData<T>(data: T): Promise<{ warning: string | null } | null> {
  if (!isTauriRuntime()) {
    window.localStorage.setItem(BROWSER_STORE_KEY, JSON.stringify(data));
    return null;
  }
  return invoke("save_store", { data });
}

export async function fetchAutostartEnabled(): Promise<boolean> {
  if (!isTauriRuntime()) {
    return false;
  }
  return invoke<boolean>("get_autostart_enabled");
}

export async function setNativeAutostartEnabled(
  enabled: boolean,
): Promise<boolean> {
  if (!isTauriRuntime()) {
    return enabled;
  }
  return invoke<boolean>("set_autostart_enabled", { enabled });
}

export async function sendGentleNotification(
  title: string,
  body: string,
): Promise<void> {
  if (!isTauriRuntime()) {
    if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      new Notification(title, { body });
    }
    return;
  }
  await invoke<void>("send_gentle_notification", { title, body });
}

export async function exportStoreBackup<T>(data: T): Promise<string | null> {
  if (!isTauriRuntime()) {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cozydesk-backup.json";
    a.click();
    URL.revokeObjectURL(url);
    return "cozydesk-backup.json";
  }
  return invoke<string | null>("export_store_backup", { data });
}

export async function importStoreBackup<T>(undo = false): Promise<T | null> {
  if (!isTauriRuntime()) {
    throw new Error("请在桌面客户端中导入 JSON 备份文件");
  }
  return invoke<T | null>("import_store_backup", { undo });
}

export function restoreStoreBackup(data: unknown): Promise<void> {
  return invoke("restore_store_backup", { data });
}

export async function subscribePrepareQuit(handler: () => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen("prepare-quit", handler);
}

export function finishQuit(saved: boolean): Promise<void> {
  return invoke("finish_quit", { saved });
}

export async function takeRecoveryNotice(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke("take_recovery_notice");
}

export async function listHistoryBackups(): Promise<HistoryBackupEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<HistoryBackupEntry[]>("list_history_backups");
}

export async function createHistoryBackup<T>(
  data: T,
): Promise<HistoryBackupEntry[]> {
  if (!isTauriRuntime()) return [];
  return invoke<HistoryBackupEntry[]>("create_history_backup", { data });
}

export async function previewHistoryBackup<T>(fileName: string): Promise<T> {
  return invoke<T>("preview_history_backup", { fileName });
}

export async function pickBackupFolder(): Promise<string | null> {
  if (!isTauriRuntime()) {
    throw new Error("请在桌面客户端中选择自动备份目录");
  }
  return invoke<string | null>("pick_backup_folder");
}

export async function applyGlobalShortcuts(
  config: ShortcutConfig,
): Promise<ShortcutApplyResult> {
  if (!isTauriRuntime()) {
    return { registered: [], conflicts: [] };
  }
  return invoke<ShortcutApplyResult>("apply_global_shortcuts", { config });
}

export async function subscribeShortcutAction(
  handler: (action: string) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<string>(EVENT_SHORTCUT_ACTION, (event) => {
    handler(event.payload);
  });
}

export async function fetchAppVersion(): Promise<string> {
  if (!isTauriRuntime()) {
    return "1.0.1";
  }
  return invoke<string>("get_app_version");
}

export async function checkForAppUpdates(
  mirrorPrefix?: string,
): Promise<UpdateCheckResult> {
  if (!isTauriRuntime()) {
    return {
      currentVersion: "1.0.1",
      latestVersion: "1.0.1",
      hasUpdate: false,
      releaseTitle: "CozyDesk v1.0.1",
      releaseNotes: "浏览器预览模式不支持调用原生在线更新。",
      publishedAt: null,
      releaseUrl: "https://github.com/jinbilianshao99/CozyDesk/releases",
      assetName: null,
      assetUrl: null,
      assetSize: null,
      assetSha256: null,
      source: "browser-preview",
    };
  }
  return invoke<UpdateCheckResult>("check_for_updates", {
    mirrorPrefix: mirrorPrefix?.trim() ? mirrorPrefix.trim() : null,
  });
}

export async function downloadUpdateInstaller(params: {
  version: string;
  assetUrl: string;
  assetName: string;
  expectedSha256?: string | null;
  mirrorPrefix?: string;
}): Promise<DownloadedUpdateInfo> {
  if (!isTauriRuntime()) {
    throw new Error("请在 Windows 桌面客户端中下载更新安装包");
  }
  return invoke<DownloadedUpdateInfo>("download_update_installer", {
    version: params.version,
    assetUrl: params.assetUrl,
    assetName: params.assetName,
    expectedSha256: params.expectedSha256 ?? null,
    mirrorPrefix: params.mirrorPrefix?.trim() ? params.mirrorPrefix.trim() : null,
  });
}

export async function cancelNativeUpdateDownload(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke<void>("cancel_update_download");
}

export async function installNativeDownloadedUpdate(): Promise<void> {
  if (!isTauriRuntime()) {
    throw new Error("请在 Windows 桌面客户端中执行安装升级");
  }
  await invoke<void>("install_downloaded_update");
}

export async function openExternalRepoUrl(url: string): Promise<void> {
  if (!isTauriRuntime()) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  await invoke<void>("open_external_url", { url });
}

export async function subscribeOpenUpdates(
  handler: () => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<void>(EVENT_OPEN_UPDATES, () => {
    handler();
  });
}

export async function subscribeUpdateDownloadProgress(
  handler: (progress: UpdateDownloadProgress) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<UpdateDownloadProgress>(
    EVENT_UPDATE_DOWNLOAD_PROGRESS,
    (event) => {
      handler(event.payload);
    },
  );
}
