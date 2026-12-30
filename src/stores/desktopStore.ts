import { create } from "zustand";
import { version as PACKAGE_VERSION } from "../../package.json";
import {
  applyGlobalShortcuts,
  cancelNativeUpdateDownload,
  checkForAppUpdates,
  downloadUpdateInstaller,
  fetchAppVersion,
  fetchDesktopState,
  fetchFullscreenState,
  installNativeDownloadedUpdate,
  isTauriRuntime,
  listBuiltinWallpapers,
  reapplyNativeDesktopBottom,
  setNativeClickThrough,
  setNativeLayoutLocked,
  setNativeParticlesEnabled,
  setNativeWidgetsHidden,
  subscribeDesktopState,
  subscribeFullscreenState,
  subscribeOpenGuide,
  subscribeOpenSettings,
  subscribeOpenUpdates,
  subscribeShortcutAction,
  subscribeUpdateDownloadProgress,
  type BuiltinWallpaper,
  type DesktopModeState,
  type DownloadedUpdateInfo,
  type ShortcutApplyResult,
  type ShortcutConfig,
  type ShortcutConflict,
  type UpdateCheckResult,
  type UpdateDownloadProgress,
} from "../lib/desktopBridge";
import type { TypographyTargetId } from "../lib/typographyTypes";
import { useJournalStore } from "./journalStore";

export type SettingsTabId = "wallpaper" | "typography" | "system" | "safety" | "care";
export type QuickCaptureTab = "todo" | "memo";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "verifying"
  | "ready"
  | "error";

interface DesktopStore extends DesktopModeState {
  appVersion: string;
  isTauri: boolean;
  isSyncing: boolean;
  isFullscreenPaused: boolean;
  careStatus: string;
  settingsOpen: boolean;
  settingsTab: SettingsTabId;
  settingsFocusModule: TypographyTargetId | "global";
  guideOpen: boolean;
  quickCaptureOpen: boolean;
  quickCaptureTab: QuickCaptureTab;
  focusToggleSeq: number;
  handledFocusToggleSeq: number;
  shortcutConflicts: ShortcutConflict[];
  libraryScanned: boolean;
  wallpaperLight: number | null;
  builtinWallpapers: BuiltinWallpaper[];
  builtinWallpapersLoading: boolean;
  errorMessage: string | null;
  interactionCount: number;
  lastActionText: string;
  updateStatus: UpdateStatus;
  updateInfo: UpdateCheckResult | null;
  updateProgress: UpdateDownloadProgress | null;
  downloadedUpdate: DownloadedUpdateInfo | null;
  updateError: string | null;
  lastUpdateCheckAt: number | null;
  initSync: () => Promise<() => void>;
  refreshBuiltinWallpapers: () => Promise<BuiltinWallpaper[]>;
  toggleClickThrough: (enabled: boolean) => Promise<void>;
  toggleLayoutLocked: (locked: boolean) => Promise<void>;
  toggleParticlesEnabled: (enabled: boolean) => Promise<void>;
  toggleWidgetsHidden: (hidden: boolean) => Promise<void>;
  syncShortcuts: (config: ShortcutConfig) => Promise<ShortcutApplyResult>;
  setQuickCapture: (open: boolean, tab?: QuickCaptureTab) => void;
  consumeFocusToggle: () => boolean;
  setSettingsOpen: (open: boolean) => void;
  setSettingsTab: (tab: SettingsTabId) => void;
  openSettingsAt: (
    tab: SettingsTabId,
    focusModule?: TypographyTargetId | "global",
  ) => void;
  setGuideOpen: (open: boolean) => void;
  reapplyDesktopBottom: () => Promise<void>;
  checkForUpdates: (options?: {
    silent?: boolean;
  }) => Promise<UpdateCheckResult | null>;
  startUpdateDownload: () => Promise<void>;
  cancelUpdateDownload: () => Promise<void>;
  installUpdateNow: () => Promise<void>;
  dismissUpdateError: () => void;
  recordInteraction: (label: string) => void;
  clearError: () => void;
}

function formatNow(): string {
  const now = new Date();
  return now.toLocaleTimeString("zh-CN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export const useDesktopStore = create<DesktopStore>((set, get) => ({
  appVersion: PACKAGE_VERSION,
  clickThrough: false,
  layoutLocked: true,
  particlesEnabled: true,
  wallpaperBehindIcons: false,
  widgetsHidden: false,
  isTauri: isTauriRuntime(),
  isSyncing: false,
  isFullscreenPaused: false,
  careStatus: "",
  settingsOpen: false,
  settingsTab: "wallpaper",
  settingsFocusModule: "global",
  guideOpen: false,
  quickCaptureOpen: false,
  quickCaptureTab: "todo",
  focusToggleSeq: 0,
  handledFocusToggleSeq: 0,
  shortcutConflicts: [],
  libraryScanned: false,
  wallpaperLight: null,
  builtinWallpapers: [],
  builtinWallpapersLoading: false,
  errorMessage: null,
  interactionCount: 0,
  lastActionText: "已就绪",
  updateStatus: "idle",
  updateInfo: null,
  updateProgress: null,
  downloadedUpdate: null,
  updateError: null,
  lastUpdateCheckAt: null,

  initSync: async () => {
    set({ isSyncing: true, errorMessage: null, isTauri: isTauriRuntime() });
    try {
      const [initial, isFullscreen, version] = await Promise.all([
        fetchDesktopState(),
        fetchFullscreenState(),
        fetchAppVersion(),
      ]);
      set({
        appVersion: version,
        clickThrough: initial.clickThrough,
        layoutLocked: initial.layoutLocked,
        particlesEnabled: initial.particlesEnabled,
        wallpaperBehindIcons: initial.wallpaperBehindIcons,
        widgetsHidden: initial.widgetsHidden,
        isFullscreenPaused: isFullscreen,
      });
    } catch (error) {
      set({
        errorMessage: `读取桌面状态失败：${String(error)}`,
      });
    } finally {
      set({ isSyncing: false });
    }

    const [
      unlistenMode,
      unlistenFullscreen,
      unlistenSettings,
      unlistenGuide,
      unlistenShortcut,
      unlistenUpdates,
      unlistenProgress,
    ] = await Promise.all([
      subscribeDesktopState((next) => {
        set({
          clickThrough: next.clickThrough,
          layoutLocked: next.layoutLocked,
          particlesEnabled: next.particlesEnabled,
          wallpaperBehindIcons: next.wallpaperBehindIcons,
          widgetsHidden: next.widgetsHidden,
          lastActionText: `托盘/系统同步 ${formatNow()}`,
        });
      }),
      subscribeFullscreenState((payload) => {
        set({
          isFullscreenPaused: payload.isFullscreen,
          lastActionText: payload.isFullscreen
            ? `检测到全屏应用，已暂停动效 · ${formatNow()}`
            : `已恢复桌面氛围动效 · ${formatNow()}`,
        });
      }),
      subscribeOpenSettings(() => {
        set({ settingsOpen: true, guideOpen: false, quickCaptureOpen: false });
      }),
      subscribeOpenGuide(() => {
        set({ guideOpen: true, settingsOpen: false, quickCaptureOpen: false });
      }),
      subscribeShortcutAction((action) => {
        if (action === "quickCapture") {
          set({
            quickCaptureOpen: true,
            settingsOpen: false,
            guideOpen: false,
            lastActionText: `快捷记录 · ${formatNow()}`,
          });
        } else if (action === "newTodo") {
          set({
            quickCaptureOpen: true,
            quickCaptureTab: "todo",
            settingsOpen: false,
            guideOpen: false,
            lastActionText: `快捷添加待办 · ${formatNow()}`,
          });
        } else if (action === "newMemo") {
          set({
            quickCaptureOpen: true,
            quickCaptureTab: "memo",
            settingsOpen: false,
            guideOpen: false,
            lastActionText: `快捷新建便签 · ${formatNow()}`,
          });
        } else if (action === "toggleFocus") {
          const journal = useJournalStore.getState();
          journal.updateWidgetLayout("pomodoro", { visible: true });
          set((state) => ({
            widgetsHidden: false,
            focusToggleSeq: state.focusToggleSeq + 1,
            lastActionText: `番茄钟快捷控制 · ${formatNow()}`,
          }));
        }
      }),
      subscribeOpenUpdates(() => {
        set({
          settingsOpen: true,
          guideOpen: false,
          quickCaptureOpen: false,
          settingsTab: "system",
        });
        const status = get().updateStatus;
        if (
          status !== "downloading" &&
          status !== "verifying" &&
          status !== "ready"
        ) {
          void get().checkForUpdates();
        }
      }),
      subscribeUpdateDownloadProgress((progress) => {
        set((state) => {
          if (progress.status === "verifying") {
            return { updateStatus: "verifying", updateProgress: progress };
          }
          if (progress.status === "ready") {
            return { updateStatus: "ready", updateProgress: progress };
          }
          if (progress.status === "cancelled") {
            return {
              updateStatus: state.updateInfo?.hasUpdate ? "available" : "idle",
              updateProgress: null,
            };
          }
          if (progress.status === "downloading") {
            return { updateStatus: "downloading", updateProgress: progress };
          }
          return { updateProgress: progress };
        });
      }),
    ]);

    return () => {
      unlistenMode();
      unlistenFullscreen();
      unlistenSettings();
      unlistenGuide();
      unlistenShortcut();
      unlistenUpdates();
      unlistenProgress();
    };
  },

  refreshBuiltinWallpapers: async () => {
    set({ builtinWallpapersLoading: true });
    try {
      const list = await listBuiltinWallpapers();
      const prevList = get().builtinWallpapers;
      const unchanged =
        prevList.length === list.length &&
        prevList.every((prevItem, idx) => {
          const nextItem = list[idx];
          return (
            prevItem.id === nextItem.id &&
            prevItem.path === nextItem.path &&
            prevItem.name === nextItem.name &&
            prevItem.type === nextItem.type &&
            prevItem.fileName === nextItem.fileName &&
            prevItem.canSyncSystem === nextItem.canSyncSystem
          );
        });
      if (!unchanged) {
        set({ builtinWallpapers: list });
      }

      if (isTauriRuntime()) {
        const journal = useJournalStore.getState();
        const wp = journal.wallpaper;
        if (wp.mode === "builtin") {
          const matched = list.find(
            (item) =>
              (wp.builtinId && item.id === wp.builtinId) ||
              (wp.builtinPath && item.path === wp.builtinPath),
          );
          if (matched) {
            if (
              wp.builtinId !== matched.id ||
              wp.builtinPath !== matched.path ||
              wp.builtinName !== matched.name ||
              wp.builtinType !== matched.type ||
              wp.builtinCanSyncSystem !== matched.canSyncSystem
            ) {
              journal.updateWallpaper({
                builtinId: matched.id,
                builtinPath: matched.path,
                builtinName: matched.name,
                builtinType: matched.type,
                builtinCanSyncSystem: matched.canSyncSystem,
              });
            }
          } else {
            journal.updateWallpaper({
              mode: "preset",
              plan: wp.plan,
              builtinId: null,
              builtinPath: null,
              builtinName: null,
              builtinType: null,
              builtinCanSyncSystem: false,
            });
          }
        }
      }

      return list;
    } catch (error) {
      set({ errorMessage: `扫描内置壁纸失败：${String(error)}` });
      return [];
    } finally {
      set({ builtinWallpapersLoading: false, libraryScanned: true });
    }
  },

  toggleClickThrough: async (enabled: boolean) => {
    set({ isSyncing: true, errorMessage: null });
    try {
      const prev = get();
      const next = await setNativeClickThrough(enabled);
      set({
        clickThrough: next.clickThrough,
        layoutLocked: isTauriRuntime() ? next.layoutLocked : prev.layoutLocked,
        particlesEnabled: isTauriRuntime()
          ? next.particlesEnabled
          : prev.particlesEnabled,
        wallpaperBehindIcons: isTauriRuntime()
          ? next.wallpaperBehindIcons
          : prev.wallpaperBehindIcons,
        interactionCount: prev.interactionCount + 1,
        lastActionText: enabled
          ? "已开启穿透（右下角状态栏右键图标关闭）"
          : `已关闭穿透，恢复可编辑 · ${formatNow()}`,
      });
    } catch (error) {
      set({ errorMessage: `切换穿透模式失败：${String(error)}` });
    } finally {
      set({ isSyncing: false });
    }
  },

  toggleLayoutLocked: async (locked: boolean) => {
    set({ isSyncing: true, errorMessage: null });
    try {
      const prev = get();
      const next = await setNativeLayoutLocked(locked);
      set({
        layoutLocked: next.layoutLocked,
        clickThrough: isTauriRuntime() ? next.clickThrough : prev.clickThrough,
        particlesEnabled: isTauriRuntime()
          ? next.particlesEnabled
          : prev.particlesEnabled,
        wallpaperBehindIcons: isTauriRuntime()
          ? next.wallpaperBehindIcons
          : prev.wallpaperBehindIcons,
        interactionCount: prev.interactionCount + 1,
        lastActionText: `${locked ? "已锁定并保存排版" : "已进入自由排版模式"} · ${formatNow()}`,
      });
    } catch (error) {
      set({ errorMessage: `切换锁定状态失败：${String(error)}` });
    } finally {
      set({ isSyncing: false });
    }
  },

  toggleParticlesEnabled: async (enabled: boolean) => {
    set({ isSyncing: true, errorMessage: null });
    try {
      const prev = get();
      const next = await setNativeParticlesEnabled(enabled);
      set({
        particlesEnabled: next.particlesEnabled,
        clickThrough: isTauriRuntime() ? next.clickThrough : prev.clickThrough,
        layoutLocked: isTauriRuntime() ? next.layoutLocked : prev.layoutLocked,
        wallpaperBehindIcons: isTauriRuntime()
          ? next.wallpaperBehindIcons
          : prev.wallpaperBehindIcons,
        interactionCount: prev.interactionCount + 1,
        lastActionText: `${enabled ? "已开启氛围粒子" : "已关闭氛围粒子"} · ${formatNow()}`,
      });
    } catch (error) {
      set({ errorMessage: `切换动效状态失败：${String(error)}` });
    } finally {
      set({ isSyncing: false });
    }
  },

  toggleWidgetsHidden: async (hidden: boolean) => {
    set({ isSyncing: true, errorMessage: null });
    try {
      const prev = get();
      const next = await setNativeWidgetsHidden(hidden);
      set({
        widgetsHidden: next.widgetsHidden,
        clickThrough: isTauriRuntime() ? next.clickThrough : prev.clickThrough,
        layoutLocked: isTauriRuntime() ? next.layoutLocked : prev.layoutLocked,
        particlesEnabled: isTauriRuntime()
          ? next.particlesEnabled
          : prev.particlesEnabled,
        wallpaperBehindIcons: isTauriRuntime()
          ? next.wallpaperBehindIcons
          : prev.wallpaperBehindIcons,
        interactionCount: prev.interactionCount + 1,
        lastActionText: hidden
          ? `已进入隐私隐藏 · ${formatNow()}`
          : `已恢复显示组件 · ${formatNow()}`,
      });
    } catch (error) {
      set({ errorMessage: `切换隐私隐藏失败：${String(error)}` });
    } finally {
      set({ isSyncing: false });
    }
  },

  syncShortcuts: async (config: ShortcutConfig) => {
    const result = await applyGlobalShortcuts(config);
    set({ shortcutConflicts: result.conflicts });
    return result;
  },

  setQuickCapture: (open: boolean, tab?: QuickCaptureTab) =>
    set((state) => ({
      quickCaptureOpen: open,
      quickCaptureTab: tab ?? state.quickCaptureTab,
      settingsOpen: open ? false : state.settingsOpen,
      guideOpen: open ? false : state.guideOpen,
    })),

  consumeFocusToggle: () => {
    const { focusToggleSeq, handledFocusToggleSeq } = get();
    if (focusToggleSeq <= handledFocusToggleSeq) return false;
    set({ handledFocusToggleSeq: focusToggleSeq });
    return true;
  },

  setSettingsOpen: (open: boolean) =>
    set((state) => ({
      settingsOpen: open,
      guideOpen: open ? false : state.guideOpen,
      quickCaptureOpen: open ? false : state.quickCaptureOpen,
    })),

  setSettingsTab: (tab: SettingsTabId) => set({ settingsTab: tab }),

  openSettingsAt: (
    tab: SettingsTabId,
    focusModule?: TypographyTargetId | "global",
  ) =>
    set((state) => ({
      settingsOpen: true,
      guideOpen: false,
      settingsTab: tab,
      settingsFocusModule: focusModule ?? state.settingsFocusModule,
    })),

  setGuideOpen: (open: boolean) =>
    set((state) => ({
      guideOpen: open,
      settingsOpen: open ? false : state.settingsOpen,
    })),

  reapplyDesktopBottom: async () => {
    set({ isSyncing: true, errorMessage: null });
    try {
      await reapplyNativeDesktopBottom();
      const refreshed = await fetchDesktopState();
      set((state) => ({
        wallpaperBehindIcons: refreshed.wallpaperBehindIcons,
        interactionCount: state.interactionCount + 1,
        lastActionText: `已重新贴底 · ${formatNow()}`,
      }));
    } catch (error) {
      set({ errorMessage: `重新贴底失败：${String(error)}` });
    } finally {
      set({ isSyncing: false });
    }
  },

  checkForUpdates: async (options) => {
    const silent = Boolean(options?.silent);
    const currentStatus = get().updateStatus;
    if (
      currentStatus === "checking" ||
      currentStatus === "downloading" ||
      currentStatus === "verifying"
    ) {
      return get().updateInfo;
    }

    if (!silent) {
      set({ updateStatus: "checking", updateError: null });
    }

    try {
      const mirrorPrefix = useJournalStore.getState().updater.mirrorPrefix;
      const result = await checkForAppUpdates(mirrorPrefix);
      const prevDownloaded = get().downloadedUpdate;
      const keepReady =
        result.hasUpdate &&
        prevDownloaded !== null &&
        prevDownloaded.version === result.latestVersion;

      set({
        appVersion: result.currentVersion,
        updateInfo: result,
        lastUpdateCheckAt: Date.now(),
        updateError: null,
        updateStatus: keepReady
          ? "ready"
          : result.hasUpdate
            ? "available"
            : "up-to-date",
        downloadedUpdate: keepReady ? prevDownloaded : null,
      });

      if (!silent) {
        get().recordInteraction(
          result.hasUpdate
            ? `更新：发现新版本 v${result.latestVersion}`
            : `更新：当前 v${result.currentVersion} 已是最新`,
        );
      }
      return result;
    } catch (error) {
      if (!silent) {
        set({
          updateStatus: "error",
          updateError: String(error),
          lastUpdateCheckAt: Date.now(),
        });
      }
      return null;
    }
  },

  startUpdateDownload: async () => {
    const info = get().updateInfo;
    if (!info || !info.hasUpdate || !info.assetUrl || !info.assetName) {
      set({
        updateStatus: "error",
        updateError:
          "未找到可用的 Windows 安装包，请点击「浏览器打开下载页」手动获取",
      });
      return;
    }

    set({
      updateStatus: "downloading",
      updateError: null,
      downloadedUpdate: null,
      updateProgress: {
        downloadedBytes: 0,
        totalBytes: info.assetSize,
        percent: 0,
        speedBytesPerSec: 0,
        status: "downloading",
      },
    });

    try {
      const mirrorPrefix = useJournalStore.getState().updater.mirrorPrefix;
      const downloaded = await downloadUpdateInstaller({
        version: info.latestVersion,
        assetUrl: info.assetUrl,
        assetName: info.assetName,
        expectedSha256: info.assetSha256,
        mirrorPrefix,
      });
      set({
        updateStatus: "ready",
        downloadedUpdate: downloaded,
        updateError: null,
      });
      get().recordInteraction(`更新：v${downloaded.version} 下载并校验完成`);
    } catch (error) {
      const msg = String(error);
      if (msg.includes("已取消下载")) {
        set({
          updateStatus: info.hasUpdate ? "available" : "idle",
          updateProgress: null,
          updateError: null,
        });
      } else {
        set({
          updateStatus: "error",
          updateProgress: null,
          updateError: msg,
        });
      }
    }
  },

  cancelUpdateDownload: async () => {
    try {
      await cancelNativeUpdateDownload();
    } catch {
      // Ignore cancel race errors.
    }
  },

  installUpdateNow: async () => {
    try {
      await useJournalStore.getState().flushSave();
      await installNativeDownloadedUpdate();
    } catch (error) {
      set({
        updateStatus: "error",
        updateError: String(error),
      });
    }
  },

  dismissUpdateError: () =>
    set((state) => ({
      updateError: null,
      updateStatus: state.updateInfo?.hasUpdate ? "available" : "idle",
    })),

  recordInteraction: (label: string) => {
    set((state) => ({
      interactionCount: state.interactionCount + 1,
      lastActionText: `${label} · ${formatNow()}`,
    }));
  },

  clearError: () => set({ errorMessage: null }),
}));
