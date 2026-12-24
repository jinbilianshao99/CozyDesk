import { useEffect, useRef } from "react";
import { DailyQuoteSticker } from "./components/DailyQuoteSticker";
import { ModeIndicatorBar } from "./components/ModeIndicatorBar";
import { SettingsModal } from "./components/SettingsModal";
import { WallpaperCanvas } from "./components/WallpaperCanvas";
import { WallpaperLayer } from "./components/WallpaperLayer";
import { WidgetCanvas } from "./components/WidgetCanvas";
import { useDesktopStore } from "./stores/desktopStore";
import { useJournalStore } from "./stores/journalStore";

export default function App() {
  const initSync = useDesktopStore((state) => state.initSync);
  const refreshBuiltinWallpapers = useDesktopStore(
    (state) => state.refreshBuiltinWallpapers,
  );
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const hydrate = useJournalStore((state) => state.hydrate);
  const flushSave = useJournalStore((state) => state.flushSave);

  const prevLockedRef = useRef(layoutLocked);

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

  return (
    <div className="relative w-screen h-screen bg-transparent overflow-hidden">
      <WallpaperLayer />
      <WallpaperCanvas />
      <DailyQuoteSticker />
      <ModeIndicatorBar />
      <WidgetCanvas />
      <SettingsModal />
    </div>
  );
}
