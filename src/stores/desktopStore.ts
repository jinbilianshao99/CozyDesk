import { create } from "zustand";
import {
  fetchDesktopState,
  fetchFullscreenState,
  isTauriRuntime,
  listBuiltinWallpapers,
  reapplyNativeDesktopBottom,
  setNativeClickThrough,
  setNativeLayoutLocked,
  setNativeParticlesEnabled,
  subscribeDesktopState,
  subscribeFullscreenState,
  subscribeOpenGuide,
  subscribeOpenSettings,
  type BuiltinWallpaper,
  type DesktopModeState,
} from "../lib/desktopBridge";
import { useJournalStore } from "./journalStore";

interface DesktopStore extends DesktopModeState {
  isTauri: boolean;
  isSyncing: boolean;
  isFullscreenPaused: boolean;
  settingsOpen: boolean;
  guideOpen: boolean;
  builtinWallpapers: BuiltinWallpaper[];
  builtinWallpapersLoading: boolean;
  errorMessage: string | null;
  interactionCount: number;
  lastActionText: string;
  initSync: () => Promise<() => void>;
  refreshBuiltinWallpapers: () => Promise<BuiltinWallpaper[]>;
  toggleClickThrough: (enabled: boolean) => Promise<void>;
  toggleLayoutLocked: (locked: boolean) => Promise<void>;
  toggleParticlesEnabled: (enabled: boolean) => Promise<void>;
  setSettingsOpen: (open: boolean) => void;
  setGuideOpen: (open: boolean) => void;
  reapplyDesktopBottom: () => Promise<void>;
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
  clickThrough: false,
  layoutLocked: true,
  particlesEnabled: true,
  wallpaperBehindIcons: false,
  isTauri: isTauriRuntime(),
  isSyncing: false,
  isFullscreenPaused: false,
  settingsOpen: false,
  guideOpen: false,
  builtinWallpapers: [],
  builtinWallpapersLoading: false,
  errorMessage: null,
  interactionCount: 0,
  lastActionText: "已就绪",

  initSync: async () => {
    set({ isSyncing: true, errorMessage: null, isTauri: isTauriRuntime() });
    try {
      const [initial, isFullscreen] = await Promise.all([
        fetchDesktopState(),
        fetchFullscreenState(),
      ]);
      set({
        clickThrough: initial.clickThrough,
        layoutLocked: initial.layoutLocked,
        particlesEnabled: initial.particlesEnabled,
        wallpaperBehindIcons: initial.wallpaperBehindIcons,
        isFullscreenPaused: isFullscreen,
      });
    } catch (error) {
      set({
        errorMessage: `读取桌面状态失败：${String(error)}`,
      });
    } finally {
      set({ isSyncing: false });
    }

    const [unlistenMode, unlistenFullscreen, unlistenSettings, unlistenGuide] =
      await Promise.all([
        subscribeDesktopState((next) => {
          set({
            clickThrough: next.clickThrough,
            layoutLocked: next.layoutLocked,
            particlesEnabled: next.particlesEnabled,
            wallpaperBehindIcons: next.wallpaperBehindIcons,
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
          set({ settingsOpen: true, guideOpen: false });
        }),
        subscribeOpenGuide(() => {
          set({ guideOpen: true, settingsOpen: false });
        }),
      ]);

    return () => {
      unlistenMode();
      unlistenFullscreen();
      unlistenSettings();
      unlistenGuide();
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
      set({ builtinWallpapersLoading: false });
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
        lastActionText: `${enabled ? "已开启穿透" : "已关闭穿透"} · ${formatNow()}`,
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

  setSettingsOpen: (open: boolean) =>
    set((state) => ({
      settingsOpen: open,
      guideOpen: open ? false : state.guideOpen,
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

  recordInteraction: (label: string) => {
    set((state) => ({
      interactionCount: state.interactionCount + 1,
      lastActionText: `${label} · ${formatNow()}`,
    }));
  },

  clearError: () => set({ errorMessage: null }),
}));
