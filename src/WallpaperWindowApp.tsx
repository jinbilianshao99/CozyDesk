import { useEffect, useState } from "react";
import { WallpaperCanvasView } from "./components/WallpaperCanvas";
import { WallpaperLayerView } from "./components/WallpaperLayer";
import {
  fetchDesktopState,
  fetchFullscreenState,
  fetchWallpaperState,
  loadStoreData,
  subscribeDesktopState,
  subscribeFullscreenState,
  subscribeWallpaperChanged,
} from "./lib/desktopBridge";
import {
  createDefaultWallpaperSettings,
  normalizeLoadedData,
  normalizeWallpaper,
  type WallpaperSettings,
} from "./stores/journalStore";

export default function WallpaperWindowApp() {
  const [wallpaper, setWallpaper] = useState<WallpaperSettings>(() =>
    createDefaultWallpaperSettings(),
  );
  const [particlesEnabled, setParticlesEnabled] = useState(true);
  const [isFullscreenPaused, setIsFullscreenPaused] = useState(false);

  useEffect(() => {
    let disposed = false;
    const unlisteners: Array<() => void> = [];

    const init = async () => {
      try {
        const [syncedWallpaper, storedData, desktopState, fullscreen] =
          await Promise.all([
            fetchWallpaperState<unknown>(),
            loadStoreData<unknown>(),
            fetchDesktopState(),
            fetchFullscreenState(),
          ]);

        if (disposed) return;

        if (syncedWallpaper && typeof syncedWallpaper === "object") {
          setWallpaper(normalizeWallpaper(syncedWallpaper));
        } else if (storedData && typeof storedData === "object") {
          setWallpaper(normalizeLoadedData(storedData).wallpaper);
        }

        setParticlesEnabled(desktopState.particlesEnabled);
        setIsFullscreenPaused(fullscreen);
      } catch {
        // Keep safe defaults if initial IPC fails during startup.
      }

      const [unlistenWallpaper, unlistenDesktop, unlistenFullscreen] =
        await Promise.all([
          subscribeWallpaperChanged<unknown>((next) => {
            if (!disposed) {
              setWallpaper(normalizeWallpaper(next));
            }
          }),
          subscribeDesktopState((next) => {
            if (!disposed) {
              setParticlesEnabled(next.particlesEnabled);
            }
          }),
          subscribeFullscreenState((payload) => {
            if (!disposed) {
              setIsFullscreenPaused(payload.isFullscreen);
            }
          }),
        ]);

      if (disposed) {
        unlistenWallpaper();
        unlistenDesktop();
        unlistenFullscreen();
      } else {
        unlisteners.push(unlistenWallpaper, unlistenDesktop, unlistenFullscreen);
      }
    };

    void init();

    return () => {
      disposed = true;
      for (const fn of unlisteners) {
        fn();
      }
    };
  }, []);

  return (
    <div className="relative w-screen h-screen bg-transparent overflow-hidden">
      <WallpaperLayerView
        wallpaper={wallpaper}
        isFullscreenPaused={isFullscreenPaused}
      />
      <WallpaperCanvasView
        particlesEnabled={particlesEnabled}
        isFullscreenPaused={isFullscreenPaused}
        pauseOnFullscreen={wallpaper.pauseOnFullscreen}
        particleStyle={wallpaper.particleStyle}
      />
    </div>
  );
}
