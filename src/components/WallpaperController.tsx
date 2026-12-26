import { memo, useEffect, useMemo } from "react";
import { isTauriRuntime, toAssetUrl } from "../lib/desktopBridge";
import { scheduledWallpaper, wallpaperChoices } from "../lib/wallpaperPlan";
import { useDesktopStore } from "../stores/desktopStore";
import { useJournalStore } from "../stores/journalStore";

// A single timer follows the next switch. Focus and visibility events catch up after sleep.
export const WallpaperController = memo(function WallpaperController() {
  const plan = useJournalStore((s) => s.wallpaper.plan);
  const autoInk = useJournalStore((s) => s.wallpaper.autoInk);
  const mode = useJournalStore((s) => s.wallpaper.mode);
  const presetId = useJournalStore((s) => s.wallpaper.presetId);
  const builtinType = useJournalStore((s) => s.wallpaper.builtinType);
  const builtinName = useJournalStore((s) => s.wallpaper.builtinName);
  const builtinPath = useJournalStore((s) => s.wallpaper.builtinPath);
  const customPath = useJournalStore((s) => s.wallpaper.customPath);
  const customFileName = useJournalStore((s) => s.wallpaper.customFileName);
  const customKind = useJournalStore((s) => s.wallpaper.customKind);
  const update = useJournalStore((s) => s.updateWallpaper);
  const library = useDesktopStore((s) => s.builtinWallpapers);
  const scanned = useDesktopStore((s) => s.libraryScanned);
  const refresh = useDesktopStore((s) => s.refreshBuiltinWallpapers);
  const customName = customPath ? customFileName || "本地媒体" : null;
  const choices = useMemo(() => wallpaperChoices(library, customName), [library, customName]);
  const needsCatalog = mode === "builtin" || (plan.mode !== "off" &&
    [plan.dayId, plan.nightId, ...plan.favorites].some((id) => id.startsWith("builtin:")));

  useEffect(() => {
    if (isTauriRuntime() && needsCatalog && !scanned && !useDesktopStore.getState().builtinWallpapersLoading) {
      void refresh();
    }
  }, [needsCatalog, scanned, refresh]);

  useEffect(() => {
    if (plan.mode === "off" || (needsCatalog && isTauriRuntime() && !scanned)) return;
    let timer: number;
    const run = () => {
      clearTimeout(timer);
      if (plan !== useJournalStore.getState().wallpaper.plan) return;
      const { choice, next } = scheduledWallpaper(plan, choices, new Date());
      // Only change the application layer. No system wallpaper side effects.
      update({ ...choice.patch, plan });
      timer = window.setTimeout(run, Math.max(100, next - Date.now()));
    };
    const resume = () => { if (!document.hidden) run(); };
    run();
    window.addEventListener("focus", resume);
    window.addEventListener("pageshow", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", resume);
      window.removeEventListener("pageshow", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [choices, plan, update, scanned, needsCatalog]);

  const poster = mode === "builtin" && builtinType === "video"
    ? library.find((item) => item.type === "static" && item.name === builtinName) : null;
  const path = mode === "builtin" ? poster?.path ?? builtinPath
    : mode === "custom" ? customPath : null;
  const video = mode === "custom" ? customKind === "video" : !poster && builtinType === "video";
  useEffect(() => {
    const set = (brightness: number | null) => useDesktopStore.setState({ wallpaperLight: brightness });
    if (!autoInk || mode === "transparent") return set(null);
    if (mode === "preset") return set(presetId === "starry-latte" ? 0.43 : 0.92);
    set(null);
    if (!path || (!isTauriRuntime() && !path.startsWith("/"))) return;
    const media = video ? document.createElement("video") : new Image();
    let disposed = false;
    const release = () => {
      disposed = true;
      media.onload = media.onloadeddata = media.onerror = null;
      media.removeAttribute("src");
      if (media instanceof HTMLVideoElement) media.load();
    };
    const measure = () => {
      if (disposed) return;
      try {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 16;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(media, 0, 0, 16, 16);
        const pixels = ctx.getImageData(0, 0, 16, 16).data;
        let sum = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          sum += 0.213 * pixels[i] + 0.715 * pixels[i+1] + 0.072 * pixels[i+2];
        }
        set(sum / (256 * 255));
      } catch {
        // Unreadable media retains the user's manual colors.
        set(null);
      } finally { release(); }
    };
    media.crossOrigin = "anonymous";
    if (media instanceof HTMLVideoElement) {
      media.muted = true;
      media.preload = "auto";
      media.onloadeddata = measure;
    } else media.onload = measure;
    media.onerror = release;
    media.src = toAssetUrl(path);
    return () => { if (!disposed) release(); };
  }, [autoInk, mode, presetId, path, video]);
  return null;
});
