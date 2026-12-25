import { memo } from "react";
import { useDesktopStore } from "../stores/desktopStore";
import { useJournalStore } from "../stores/journalStore";
import {
  WallpaperCanvasView,
  type WallpaperCanvasViewProps,
} from "./WallpaperCanvasView";

export { WallpaperCanvasView, type WallpaperCanvasViewProps };

export const WallpaperCanvas = memo(function WallpaperCanvas() {
  const particlesEnabled = useDesktopStore((state) => state.particlesEnabled);
  const isFullscreenPaused = useDesktopStore(
    (state) => state.isFullscreenPaused,
  );
  const pauseOnFullscreen = useJournalStore(
    (state) => state.wallpaper.pauseOnFullscreen,
  );
  const particleStyle = useJournalStore(
    (state) => state.wallpaper.particleStyle,
  );

  return (
    <WallpaperCanvasView
      particlesEnabled={particlesEnabled}
      isFullscreenPaused={isFullscreenPaused}
      pauseOnFullscreen={pauseOnFullscreen}
      particleStyle={particleStyle}
    />
  );
});
