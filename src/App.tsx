import { WallpaperController } from "./components/WallpaperController";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { DailyQuoteSticker } from "./components/DailyQuoteSticker";
import { DesktopNotifications } from "./components/DesktopNotifications";
import { ModeIndicatorBar } from "./components/ModeIndicatorBar";
import { WallpaperCanvas } from "./components/WallpaperCanvas";
import { WallpaperLayer } from "./components/WallpaperLayer";
import { WidgetCanvas } from "./components/WidgetCanvas";
import {
  finishQuit,
  setNativeInteractiveRegions,
  subscribePrepareQuit,
  syncNativeWallpaperState,
  takeRecoveryNotice,
  type InteractiveRect,
} from "./lib/desktopBridge";
import { useDesktopStore } from "./stores/desktopStore";
import { useJournalStore } from "./stores/journalStore";

const LazyJournalExplorer = lazy(() => import("./components/JournalExplorer"));

const LazySettingsModal = lazy(() =>
  import("./components/SettingsModal").then((m) => ({
    default: m.SettingsModal,
  })),
);

const LazyOnboardingGuideModal = lazy(() =>
  import("./components/OnboardingGuideModal").then((m) => ({
    default: m.OnboardingGuideModal,
  })),
);

const LazyQuickCaptureModal = lazy(() =>
  import("./components/QuickCaptureModal").then((m) => ({
    default: m.QuickCaptureModal,
  })),
);

const INTERACTIVE_SELECTOR = '[data-cozy-interactive="true"]';
const INTERACTIVE_PADDING_PX = 4;
const GOOGLE_FONTS_LINK_ID = "cozydesk-google-fonts";
const GOOGLE_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Fredoka:wght@400;500;600&family=Quicksand:wght@400;500;600;700&display=swap";

function nodeAffectsInteractive(
  node: Node,
  observed: Set<HTMLElement>,
): boolean {
  if (!(node instanceof HTMLElement)) return false;
  if (observed.has(node)) return true;
  if (node.matches(INTERACTIVE_SELECTOR)) return true;
  return node.querySelector(INTERACTIVE_SELECTOR) !== null;
}

export default function App() {
  const initSync = useDesktopStore((state) => state.initSync);
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const clickThrough = useDesktopStore((state) => state.clickThrough);
  const settingsOpen = useDesktopStore((state) => state.settingsOpen);
  const guideOpen = useDesktopStore((state) => state.guideOpen);
  const quickCaptureOpen = useDesktopStore((state) => state.quickCaptureOpen);
  const widgetsHidden = useDesktopStore((state) => state.widgetsHidden);
  const toggleWidgetsHidden = useDesktopStore(
    (state) => state.toggleWidgetsHidden,
  );
  const setGuideOpen = useDesktopStore((state) => state.setGuideOpen);
  const wallpaperBehindIcons = useDesktopStore(
    (state) => state.wallpaperBehindIcons,
  );
  const isTauri = useDesktopStore((state) => state.isTauri);
  const hydrate = useJournalStore((state) => state.hydrate);
  const hydrated = useJournalStore((state) => state.hydrated);
  const loadError = useJournalStore((state) => state.hydrated ? null : state.saveError);
  const wallpaperMode = useJournalStore((state) => state.wallpaper.mode);
  const flushSave = useJournalStore((state) => state.flushSave);

  const [exploring, setExploring] = useState(false);
  const showExplorer = useCallback(() => setExploring(true), []);
  const explorerAllowed = hydrated && !widgetsHidden && !clickThrough && !settingsOpen && !guideOpen && !quickCaptureOpen;
  const [hasOpenedSettings, setHasOpenedSettings] = useState(settingsOpen);
  const [hasOpenedGuide, setHasOpenedGuide] = useState(guideOpen);
  const [hasOpenedQuickCapture, setHasOpenedQuickCapture] =
    useState(quickCaptureOpen);
  const autoOpenedGuideRef = useRef(false);
  const prevLockedRef = useRef(layoutLocked);
  const lastRegionsKeyRef = useRef<string>("");
  const [quitError, setQuitError] = useState<string | null>(null);
  const [startupError, setStartupError] = useState<string | null>(null);
  const quitting = useRef(false);

  const prepareQuit = useCallback(async (discard = false) => {
    if (quitting.current) return;
    quitting.current = true;
    setExploring(false);
    const root = document.getElementById("root");
    if (root) root.inert = true;
    try {
      if (!discard) await flushSave();
      const journal = useJournalStore.getState();
      if (!discard && journal.hydrated && journal.saveStatus === "error") {
        throw new Error(journal.saveError ?? "手账保存失败");
      }
      await finishQuit(!discard && journal.hydrated);
    } catch (error) {
      if (root) root.inert = false;
      quitting.current = false;
      setQuitError(String(error));
      if (useDesktopStore.getState().clickThrough) {
        void useDesktopStore.getState().toggleClickThrough(false);
      }
    }
  }, [flushSave]);

  useEffect(() => {
    if (settingsOpen) {
      setHasOpenedSettings(true);
    }
  }, [settingsOpen]);

  useEffect(() => {
    if (guideOpen) {
      setHasOpenedGuide(true);
    }
  }, [guideOpen]);

  useEffect(() => {
    if (quickCaptureOpen) {
      setHasOpenedQuickCapture(true);
    }
  }, [quickCaptureOpen]);

  useEffect(() => {
    if (!explorerAllowed || quitError) {
      setExploring(false);
      return;
    }
    const open = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.shiftKey || event.altKey ||
          !event.ctrlKey || event.key.toLowerCase() !== "k") return;
      event.preventDefault();
      if (!quitting.current) showExplorer();
    };
    window.addEventListener("keydown", open);
    return () => window.removeEventListener("keydown", open);
  }, [explorerAllowed, quitError, showExplorer]);

  // Global keyboard Undo/Redo outside native text inputs.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        useJournalStore.getState().undo();
      } else if ((key === "z" && event.shiftKey) || key === "y") {
        event.preventDefault();
        useJournalStore.getState().redo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!hydrated || autoOpenedGuideRef.current) return;
    autoOpenedGuideRef.current = true;
    if (!useJournalStore.getState().onboardingCompleted) {
      setGuideOpen(true);
    }
  }, [hydrated, setGuideOpen]);

  // Inject Google Fonts asynchronously after mount so startup paint never blocks on CDN.
  useEffect(() => {
    if (document.getElementById(GOOGLE_FONTS_LINK_ID)) return;
    const link = document.createElement("link");
    link.id = GOOGLE_FONTS_LINK_ID;
    link.rel = "stylesheet";
    link.media = "print";
    link.href = GOOGLE_FONTS_URL;
    link.onload = () => {
      link.media = "all";
    };
    document.head.appendChild(link);
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;

    void initSync().then((fn) => {
      if (disposed) {
        fn();
      } else {
        unlisten = fn;
      }
    });

    let unlistenQuit: (() => void) | undefined;
    void subscribePrepareQuit(() => {
      if (!disposed) void prepareQuit();
    }).then((fn) => {
      if (disposed) return fn();
      unlistenQuit = fn;
      void hydrate();
    }).catch((error) => {
      if (!disposed) setStartupError(`无法启用退出保护，请重新加载。\n${String(error)}`);
    });

    const handleBeforeUnload = () => {
      if (!quitting.current) void flushSave();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      disposed = true;
      unlisten?.();
      unlistenQuit?.();
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (!quitting.current) void flushSave();
    };
  }, [initSync, hydrate, flushSave, prepareQuit]);

  useEffect(() => {
    if (!hydrated || !isTauri) return;
    void takeRecoveryNotice().then((notice) => {
      if (notice) useDesktopStore.setState({ errorMessage: notice });
    }).catch((error) => {
      useDesktopStore.setState({ errorMessage: `无法读取恢复提示：${String(error)}` });
    });
  }, [hydrated, isTauri]);

  // Silently check GitHub Releases for a newer version 6s after startup so initial paint stays instant.
  useEffect(() => {
    if (!hydrated || !isTauri) return;
    if (!useJournalStore.getState().updater.autoCheck) return;
    const timer = window.setTimeout(() => {
      void useDesktopStore.getState().checkForUpdates({ silent: true });
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [hydrated, isTauri]);

  // Flush layout coordinates immediately whenever user switches back to locked mode.
  useEffect(() => {
    if (!prevLockedRef.current && layoutLocked) {
      void flushSave();
    }
    prevLockedRef.current = layoutLocked;
  }, [layoutLocked, flushSave]);

  // Sync wallpaper settings imperatively to the dedicated `wallpaper` window via Tauri event
  // so App itself never re-renders when wallpaper sliders/options change.
  useEffect(() => {
    if (!hydrated || !isTauri) return;

    const pushWallpaper = (wallpaper: ReturnType<typeof useJournalStore.getState>["wallpaper"]) => {
      void syncNativeWallpaperState(wallpaper).catch(() => {
        // Ignore transient IPC errors during startup/teardown.
      });
    };

    pushWallpaper(useJournalStore.getState().wallpaper);
    return useJournalStore.subscribe((state, prevState) => {
      if (state.wallpaper !== prevState.wallpaper) {
        pushWallpaper(state.wallpaper);
      }
    });
  }, [hydrated, isTauri]);

  // Report interactive widget bounding rects so Rust can dynamically pass clicks through
  // empty transparent desktop areas (allowing desktop icons on the left to remain clickable).
  useEffect(() => {
    if (!isTauri) return;

    const fullInteractive =
      !layoutLocked || settingsOpen || guideOpen || quickCaptureOpen || exploring || !!quitError;
    if (fullInteractive) {
      const key = "1|";
      if (key !== lastRegionsKeyRef.current) {
        lastRegionsKeyRef.current = key;
        void setNativeInteractiveRegions(true, []).catch(() => {
          // Ignore transient IPC errors during teardown.
        });
      }
      return;
    }

    let rafId = 0;
    const observedNodes = new Set<HTMLElement>();

    const reportRegions = () => {
      rafId = 0;
      const dpr = window.devicePixelRatio || 1;
      const regions: InteractiveRect[] = [];

      const nodes = document.querySelectorAll<HTMLElement>(INTERACTIVE_SELECTOR);
      for (const el of nodes) {
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const x = Math.max(
          0,
          Math.floor((rect.left - INTERACTIVE_PADDING_PX) * dpr),
        );
        const y = Math.max(
          0,
          Math.floor((rect.top - INTERACTIVE_PADDING_PX) * dpr),
        );
        const right = Math.ceil((rect.right + INTERACTIVE_PADDING_PX) * dpr);
        const bottom = Math.ceil((rect.bottom + INTERACTIVE_PADDING_PX) * dpr);
        regions.push({
          x,
          y,
          width: Math.max(1, right - x),
          height: Math.max(1, bottom - y),
        });
      }

      const key = `0|${regions
        .map((r) => `${r.x},${r.y},${r.width},${r.height}`)
        .join(";")}`;
      if (key === lastRegionsKeyRef.current) return;
      lastRegionsKeyRef.current = key;

      void setNativeInteractiveRegions(false, regions).catch(() => {
        // Ignore transient IPC errors during teardown.
      });
    };

    const scheduleReport = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(reportRegions);
      }
    };

    const resizeObserver = new ResizeObserver(scheduleReport);
    const syncObservedTargets = () => {
      const current = new Set(
        document.querySelectorAll<HTMLElement>(INTERACTIVE_SELECTOR),
      );
      for (const el of observedNodes) {
        if (!current.has(el)) {
          resizeObserver.unobserve(el);
          observedNodes.delete(el);
        }
      }
      for (const el of current) {
        if (!observedNodes.has(el)) {
          resizeObserver.observe(el);
          observedNodes.add(el);
        }
      }
    };

    syncObservedTargets();
    scheduleReport();

    const mutationObserver = new MutationObserver((records) => {
      let relevant = false;
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (nodeAffectsInteractive(node, observedNodes)) {
            relevant = true;
            break;
          }
        }
        if (relevant) break;
        for (const node of record.removedNodes) {
          if (nodeAffectsInteractive(node, observedNodes)) {
            relevant = true;
            break;
          }
        }
        if (relevant) break;
      }
      if (!relevant) return;
      syncObservedTargets();
      scheduleReport();
    });
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });

    const unsubscribeJournal = useJournalStore.subscribe((state, prevState) => {
      if (
        state.layouts !== prevState.layouts ||
        state.quote.hidden !== prevState.quote.hidden
      ) {
        syncObservedTargets();
        scheduleReport();
      }
    });

    window.addEventListener("resize", scheduleReport);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      unsubscribeJournal();
      window.removeEventListener("resize", scheduleReport);
    };
  }, [isTauri, layoutLocked, settingsOpen, guideOpen, quickCaptureOpen, exploring, quitError]);

  // Wait for the saved layout before mounting widgets or loading optional chunks.
  if (!hydrated) {
    if (!loadError && !startupError && !quitError) return null;
    return (
      <div role="alert" data-cozy-interactive="true"
        className="fixed top-6 right-6 max-w-md rounded-xl bg-cozy-paper p-4 text-sm text-cozy-cocoa shadow-journal">
        <p>{startupError ?? quitError ?? loadError}</p>
        <p className="mt-2">已暂停保存，避免覆盖原有数据。请检查文件大小和访问权限。</p>
        <button type="button" onClick={() => startupError ? window.location.reload() : void hydrate()}
          className="mt-3 rounded-xl bg-cozy-peach px-3 py-1 text-cozy-paper">
          {startupError ? "重新加载" : "重新读取"}
        </button>
      </div>
    );
  }

  const showFallbackWallpaper = !wallpaperBehindIcons && !clickThrough;
  const showMainCanvas =
    !wallpaperBehindIcons || wallpaperMode === "transparent";

  return (
    <div className="relative w-screen h-screen bg-transparent overflow-hidden">
      <WallpaperController />
      {showFallbackWallpaper && <WallpaperLayer />}
      {showMainCanvas && <WallpaperCanvas />}
      {!widgetsHidden && <DailyQuoteSticker />}
      {!widgetsHidden && <ModeIndicatorBar openJournal={showExplorer} />}
      {exploring && explorerAllowed && !quitError && (
        <Suspense fallback={null}>
          <LazyJournalExplorer onClose={() => setExploring(false)} />
        </Suspense>
      )}
      {!widgetsHidden && <WidgetCanvas />}
      {widgetsHidden && (
        <button
          type="button"
          data-cozy-interactive="true"
          onClick={() => void toggleWidgetsHidden(false)}
          className="fixed top-4 right-4 z-40 rounded-full bg-cozy-paper/85 hover:bg-cozy-paper border border-cozy-border px-3.5 py-1.5 text-xs font-semibold text-cozy-cocoa shadow-journal-sm backdrop-blur-sm transition-colors"
        >
          显示手账组件
        </button>
      )}
      <DesktopNotifications />
      {hasOpenedQuickCapture && (
        <Suspense fallback={null}>
          <LazyQuickCaptureModal />
        </Suspense>
      )}
      {hasOpenedSettings && (
        <Suspense fallback={null}>
          <LazySettingsModal />
        </Suspense>
      )}
      {hasOpenedGuide && (
        <Suspense fallback={null}>
          <LazyOnboardingGuideModal />
        </Suspense>
      )}
      {quitError && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-cozy-cocoa/30">
          <div role="alertdialog" aria-modal="true" aria-label="退出已暂停"
            className="max-w-md rounded-2xl bg-cozy-paper p-5 shadow-journal text-sm text-cozy-cocoa">
            <h2 className="font-semibold">退出已暂停</h2>
            <p className="my-3 break-words">{quitError}</p>
            <p>可以返回设置导出备份。放弃更改会丢失本次尚未保存的内容。</p>
            <div className="mt-4 flex gap-3 items-center justify-end text-xs">
              <button type="button" className="text-cozy-coral"
                onClick={() => void prepareQuit(true)}>放弃更改并退出</button>
              <button type="button" onClick={() => setQuitError(null)}>继续编辑</button>
              <button type="button" autoFocus
                className="rounded-xl bg-cozy-peach px-3 py-2 text-cozy-paper"
                onClick={() => void prepareQuit()}>重试并退出</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
