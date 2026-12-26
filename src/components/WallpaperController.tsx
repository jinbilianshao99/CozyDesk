import { useEffect, useMemo } from "react";
import { isTauriRuntime, toAssetUrl } from "../lib/desktopBridge";
import { scheduledWallpaper, wallpaperChoices } from "../lib/wallpaperPlan";
import { useDesktopStore } from "../stores/desktopStore";
import { useJournalStore } from "../stores/journalStore";

// A single timer follows the next switch. Focus and visibility events catch up after sleep.
export function WallpaperController() {
  const wp = useJournalStore((s) => s.wallpaper);
  const update = useJournalStore((s) => s.updateWallpaper);
  const library = useDesktopStore((s) => s.builtinWallpapers);
  const scanned = useDesktopStore((s) => s.libraryScanned);
  const refresh = useDesktopStore((s) => s.refreshBuiltinWallpapers);
  const { plan } = wp;
  const customName = wp.customPath ? wp.customFileName || "本地媒体" : null;
  const choices = useMemo(() => wallpaperChoices(library, customName), [library, customName]);
  const needsCatalog = wp.mode === "builtin" || (plan.mode !== "off" &&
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

  const poster = wp.mode === "builtin" && wp.builtinType === "video"
    ? library.find((item) => item.type === "static" && item.name === wp.builtinName) : null;
  const path = wp.mode === "builtin" ? poster?.path ?? wp.builtinPath
    : wp.mode === "custom" ? wp.customPath : null;
  const video = wp.mode === "custom" ? wp.customKind === "video" : !poster && wp.builtinType === "video";
  useEffect(() => {
    const set = (brightness: number | null) => useDesktopStore.setState({ wallpaperLight: brightness });
    if (!wp.autoInk || wp.mode === "transparent") return set(null);
    if (wp.mode === "preset") return set(wp.presetId === "starry-latte" ? 0.43 : 0.92);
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
  }, [wp.autoInk, wp.mode, wp.presetId, path, video]);
  return null;
}
