import { memo } from "react";
import { useDesktopStore } from "../stores/desktopStore";
import { useJournalStore } from "../stores/journalStore";
import {
  WallpaperLayerView,
  type WallpaperLayerViewProps,
} from "./WallpaperLayerView";

export { WallpaperLayerView, type WallpaperLayerViewProps };

export const WallpaperLayer = memo(function WallpaperLayer() {
  const wallpaper = useJournalStore((state) => state.wallpaper);
  const isFullscreenPaused = useDesktopStore(
    (state) => state.isFullscreenPaused,
  );
  return (
    <WallpaperLayerView
      wallpaper={wallpaper}
      isFullscreenPaused={isFullscreenPaused}
    />
  );
});
