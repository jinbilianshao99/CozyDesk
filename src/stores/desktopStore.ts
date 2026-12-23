import { create } from "zustand";
import {
  fetchDesktopState,
  fetchFullscreenState,
  isTauriRuntime,
  reapplyNativeDesktopBottom,
  setNativeClickThrough,
  setNativeLayoutLocked,
  setNativeParticlesEnabled,
  subscribeDesktopState,
  subscribeFullscreenState,
  subscribeOpenSettings,
  type DesktopModeState,
} from "../lib/desktopBridge";

interface DesktopStore extends DesktopModeState {
  isTauri: boolean;
  isSyncing: boolean;
  isFullscreenPaused: boolean;
  settingsOpen: boolean;
  errorMessage: string | null;
  interactionCount: number;
  lastActionText: string;
  initSync: () => Promise<() => void>;
  toggleClickThrough: (enabled: boolean) => Promise<void>;
  toggleLayoutLocked: (locked: boolean) => Promise<void>;
  toggleParticlesEnabled: (enabled: boolean) => Promise<void>;
  setSettingsOpen: (open: boolean) => void;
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
  isTauri: isTauriRuntime(),
  isSyncing: false,
  isFullscreenPaused: false,
  settingsOpen: false,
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
        isFullscreenPaused: isFullscreen,
      });
    } catch (error) {
      set({
        errorMessage: `读取桌面状态失败：${String(error)}`,
      });
    } finally {
      set({ isSyncing: false });
    }

    const [unlistenMode, unlistenFullscreen, unlistenSettings] =
      await Promise.all([
        subscribeDesktopState((next) => {
          set({
            clickThrough: next.clickThrough,
            layoutLocked: next.layoutLocked,
            particlesEnabled: next.particlesEnabled,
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
          set({ settingsOpen: true });
        }),
      ]);

    return () => {
      unlistenMode();
      unlistenFullscreen();
      unlistenSettings();
    };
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
        interactionCount: prev.interactionCount + 1,
        lastActionText: `${enabled ? "已开启氛围粒子" : "已关闭氛围粒子"} · ${formatNow()}`,
      });
    } catch (error) {
      set({ errorMessage: `切换动效状态失败：${String(error)}` });
    } finally {
      set({ isSyncing: false });
    }
  },

  setSettingsOpen: (open: boolean) => set({ settingsOpen: open }),

  reapplyDesktopBottom: async () => {
    set({ isSyncing: true, errorMessage: null });
    try {
      await reapplyNativeDesktopBottom();
      set((state) => ({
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
