import { useEffect, useState } from "react";
import { WallpaperCanvasView } from "./components/WallpaperCanvasView";
import { WallpaperLayerView } from "./components/WallpaperLayerView";
import {
  fetchDesktopState,
  fetchFullscreenState,
  fetchWallpaperState,
  isTauriRuntime,
  loadStoreData,
  subscribeDesktopState,
  subscribeFullscreenState,
  subscribeWallpaperChanged,
} from "./lib/desktopBridge";
import {
  createDefaultWallpaperSettings,
  isSameWallpaper,
  normalizeWallpaper,
  type WallpaperSettings,
} from "./lib/wallpaperTypes";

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
        const [syncedWallpaper, desktopState, fullscreen] = await Promise.all([
          fetchWallpaperState<unknown>(),
          fetchDesktopState(),
          fetchFullscreenState(),
        ]);

        if (disposed) return;

        if (syncedWallpaper && typeof syncedWallpaper === "object") {
          const next = normalizeWallpaper(syncedWallpaper);
          setWallpaper((prev) => (isSameWallpaper(prev, next) ? prev : next));
        } else if (!isTauriRuntime()) {
          // Native startup preloads wallpaper settings. Leave the one-shot full
          // journal cache to the main window, including for legacy stores.
          const storedData = await loadStoreData<Record<string, unknown>>();
          if (!disposed && storedData && typeof storedData === "object") {
            const next = normalizeWallpaper(storedData.wallpaper);
            setWallpaper((prev) => (isSameWallpaper(prev, next) ? prev : next));
          }
        }

        setParticlesEnabled(desktopState.particlesEnabled);
        setIsFullscreenPaused(fullscreen);
      } catch {
        // Keep safe defaults if initial IPC fails during startup.
      }

      const [unlistenWallpaper, unlistenDesktop, unlistenFullscreen] =
        await Promise.all([
          subscribeWallpaperChanged<unknown>((raw) => {
            if (!disposed) {
              const next = normalizeWallpaper(raw);
              setWallpaper((prev) => (isSameWallpaper(prev, next) ? prev : next));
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
        particlesEnabled={particlesEnabled && wallpaper.mode !== "transparent"}
        isFullscreenPaused={isFullscreenPaused}
        pauseOnFullscreen={wallpaper.pauseOnFullscreen}
        particleStyle={wallpaper.particleStyle}
      />
    </div>
  );
}
