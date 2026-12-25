import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { DailyQuoteSticker } from "./components/DailyQuoteSticker";
import { ModeIndicatorBar } from "./components/ModeIndicatorBar";
import { WallpaperCanvas } from "./components/WallpaperCanvas";
import { WallpaperLayer } from "./components/WallpaperLayer";
import { WidgetCanvas } from "./components/WidgetCanvas";
import {
  setNativeInteractiveRegions,
  syncNativeWallpaperState,
  type InteractiveRect,
} from "./lib/desktopBridge";
import { useDesktopStore } from "./stores/desktopStore";
import { useJournalStore } from "./stores/journalStore";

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
  const refreshBuiltinWallpapers = useDesktopStore(
    (state) => state.refreshBuiltinWallpapers,
  );
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const clickThrough = useDesktopStore((state) => state.clickThrough);
  const settingsOpen = useDesktopStore((state) => state.settingsOpen);
  const guideOpen = useDesktopStore((state) => state.guideOpen);
  const setGuideOpen = useDesktopStore((state) => state.setGuideOpen);
  const wallpaperBehindIcons = useDesktopStore(
    (state) => state.wallpaperBehindIcons,
  );
  const isTauri = useDesktopStore((state) => state.isTauri);
  const hydrate = useJournalStore((state) => state.hydrate);
  const hydrated = useJournalStore((state) => state.hydrated);
  const wallpaperMode = useJournalStore((state) => state.wallpaper.mode);
  const flushSave = useJournalStore((state) => state.flushSave);

  const [hasOpenedSettings, setHasOpenedSettings] = useState(settingsOpen);
  const [hasOpenedGuide, setHasOpenedGuide] = useState(guideOpen);
  const autoOpenedGuideRef = useRef(false);
  const prevLockedRef = useRef(layoutLocked);
  const lastRegionsKeyRef = useRef<string>("");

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

    void hydrate().then(() => {
      if (!disposed) {
        void refreshBuiltinWallpapers();
      }
    });

    const handleBeforeUnload = () => {
      void flushSave();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      disposed = true;
      unlisten?.();
      window.removeEventListener("beforeunload", handleBeforeUnload);
      void flushSave();
    };
  }, [initSync, refreshBuiltinWallpapers, hydrate, flushSave]);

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

    const fullInteractive = !layoutLocked || settingsOpen || guideOpen;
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
  }, [isTauri, layoutLocked, settingsOpen, guideOpen]);

  const showFallbackWallpaper = !wallpaperBehindIcons && !clickThrough;
  const showMainCanvas =
    !wallpaperBehindIcons || wallpaperMode === "transparent";

  return (
    <div className="relative w-screen h-screen bg-transparent overflow-hidden">
      {showFallbackWallpaper && <WallpaperLayer />}
      {showMainCanvas && <WallpaperCanvas />}
      <DailyQuoteSticker />
      <ModeIndicatorBar />
      <WidgetCanvas />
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
    </div>
  );
}
