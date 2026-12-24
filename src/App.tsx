import { useEffect, useRef } from "react";
import { DailyQuoteSticker } from "./components/DailyQuoteSticker";
import { ModeIndicatorBar } from "./components/ModeIndicatorBar";
import { SettingsModal } from "./components/SettingsModal";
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

const INTERACTIVE_PADDING_PX = 4;

export default function App() {
  const initSync = useDesktopStore((state) => state.initSync);
  const refreshBuiltinWallpapers = useDesktopStore(
    (state) => state.refreshBuiltinWallpapers,
  );
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const clickThrough = useDesktopStore((state) => state.clickThrough);
  const settingsOpen = useDesktopStore((state) => state.settingsOpen);
  const wallpaperBehindIcons = useDesktopStore(
    (state) => state.wallpaperBehindIcons,
  );
  const isTauri = useDesktopStore((state) => state.isTauri);
  const hydrate = useJournalStore((state) => state.hydrate);
  const hydrated = useJournalStore((state) => state.hydrated);
  const wallpaper = useJournalStore((state) => state.wallpaper);
  const layouts = useJournalStore((state) => state.layouts);
  const quoteHidden = useJournalStore((state) => state.quote.hidden);
  const flushSave = useJournalStore((state) => state.flushSave);

  const prevLockedRef = useRef(layoutLocked);
  const lastRegionsKeyRef = useRef<string>("");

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

  // Sync wallpaper settings to the dedicated WorkerW `wallpaper` window via Tauri event.
  useEffect(() => {
    if (!hydrated || !isTauri) return;
    void syncNativeWallpaperState(wallpaper).catch(() => {
      // Ignore transient IPC errors during startup/teardown.
    });
  }, [hydrated, isTauri, wallpaper]);

  // Report interactive widget bounding rects so Rust can dynamically pass clicks through
  // empty transparent desktop areas (allowing desktop icons on the left to remain clickable).
  useEffect(() => {
    if (!isTauri) return;

    const fullInteractive = !layoutLocked || settingsOpen;
    let rafId = 0;

    const reportRegions = () => {
      rafId = 0;
      const dpr = window.devicePixelRatio || 1;
      const regions: InteractiveRect[] = [];

      if (!fullInteractive) {
        const nodes = document.querySelectorAll<HTMLElement>(
          '[data-cozy-interactive="true"]',
        );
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
          const bottom = Math.ceil(
            (rect.bottom + INTERACTIVE_PADDING_PX) * dpr,
          );
          regions.push({
            x,
            y,
            width: Math.max(1, right - x),
            height: Math.max(1, bottom - y),
          });
        }
      }

      const key = `${fullInteractive ? "1" : "0"}|${regions
        .map((r) => `${r.x},${r.y},${r.width},${r.height}`)
        .join(";")}`;
      if (key === lastRegionsKeyRef.current) return;
      lastRegionsKeyRef.current = key;

      void setNativeInteractiveRegions(fullInteractive, regions).catch(() => {
        // Ignore transient IPC errors during teardown.
      });
    };

    const scheduleReport = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(reportRegions);
      }
    };

    const resizeObserver = new ResizeObserver(scheduleReport);
    const observeTargets = () => {
      resizeObserver.disconnect();
      const nodes = document.querySelectorAll<HTMLElement>(
        '[data-cozy-interactive="true"]',
      );
      for (const el of nodes) {
        resizeObserver.observe(el);
      }
    };

    observeTargets();
    scheduleReport();

    const mutationObserver = new MutationObserver(() => {
      observeTargets();
      scheduleReport();
    });
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
    });

    window.addEventListener("resize", scheduleReport);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener("resize", scheduleReport);
    };
  }, [isTauri, layouts, layoutLocked, settingsOpen, quoteHidden]);

  const showFallbackWallpaper = !wallpaperBehindIcons && !clickThrough;
  const showMainCanvas =
    !wallpaperBehindIcons || wallpaper.mode === "transparent";

  return (
    <div className="relative w-screen h-screen bg-transparent overflow-hidden">
      {showFallbackWallpaper && <WallpaperLayer />}
      {showMainCanvas && <WallpaperCanvas />}
      <DailyQuoteSticker />
      <ModeIndicatorBar />
      <WidgetCanvas />
      <SettingsModal />
    </div>
  );
}
