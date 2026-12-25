export type WallpaperMode = "transparent" | "preset" | "builtin" | "custom";
export type BuiltinWallpaperType = "static" | "video";
export type WallpaperPresetId =
  | "warm-winter"
  | "spring-sakura"
  | "starry-latte";
export type ParticleStyle = "snow" | "stardust" | "petals";

export interface WallpaperSettings {
  mode: WallpaperMode;
  presetId: WallpaperPresetId;
  builtinId: string | null;
  builtinPath: string | null;
  builtinName: string | null;
  builtinType: BuiltinWallpaperType | null;
  builtinCanSyncSystem: boolean;
  customPath: string | null;
  customFileName: string | null;
  customKind: "image" | "video" | null;
  customCanSyncSystem: boolean;
  syncSystemWallpaper: boolean;
  pauseOnFullscreen: boolean;
  dimOverlay: number; // 0..=0.45 warm cream veil for readability
  particleStyle: ParticleStyle;
}

const VALID_WALLPAPER_MODES: ReadonlySet<string> = new Set([
  "transparent",
  "preset",
  "builtin",
  "custom",
]);
const VALID_PRESETS: ReadonlySet<string> = new Set([
  "warm-winter",
  "spring-sakura",
  "starry-latte",
]);
const VALID_PARTICLE_STYLES: ReadonlySet<string> = new Set([
  "snow",
  "stardust",
  "petals",
]);

export function clampDimOverlay(value: number): number {
  if (!Number.isFinite(value)) return 0.08;
  return Math.max(0, Math.min(0.45, Math.round(value * 100) / 100));
}

export function createDefaultWallpaperSettings(): WallpaperSettings {
  return {
    mode: "preset",
    presetId: "warm-winter",
    builtinId: null,
    builtinPath: null,
    builtinName: null,
    builtinType: null,
    builtinCanSyncSystem: false,
    customPath: null,
    customFileName: null,
    customKind: null,
    customCanSyncSystem: false,
    syncSystemWallpaper: false,
    pauseOnFullscreen: true,
    dimOverlay: 0.08,
    particleStyle: "snow",
  };
}

export function normalizeWallpaper(raw: unknown): WallpaperSettings {
  const defaults = createDefaultWallpaperSettings();
  if (!raw || typeof raw !== "object") return defaults;
  const obj = raw as Record<string, unknown>;
  const builtinId =
    typeof obj.builtinId === "string" && obj.builtinId.length > 0
      ? obj.builtinId
      : null;
  const builtinPath =
    typeof obj.builtinPath === "string" && obj.builtinPath.length > 0
      ? obj.builtinPath
      : null;
  const builtinName =
    typeof obj.builtinName === "string" && obj.builtinName.length > 0
      ? obj.builtinName
      : null;
  const builtinType: BuiltinWallpaperType | null =
    obj.builtinType === "static" || obj.builtinType === "video"
      ? obj.builtinType
      : null;
  const customKind =
    obj.customKind === "image" || obj.customKind === "video"
      ? obj.customKind
      : null;
  const customPath =
    typeof obj.customPath === "string" && obj.customPath.length > 0
      ? obj.customPath
      : null;
  const mode =
    typeof obj.mode === "string" && VALID_WALLPAPER_MODES.has(obj.mode)
      ? (obj.mode as WallpaperMode)
      : defaults.mode;

  const resolvedMode: WallpaperMode =
    mode === "custom" && !customPath
      ? "preset"
      : mode === "builtin" && !builtinPath && !builtinId
        ? "preset"
        : mode;

  return {
    mode: resolvedMode,
    presetId:
      typeof obj.presetId === "string" && VALID_PRESETS.has(obj.presetId)
        ? (obj.presetId as WallpaperPresetId)
        : defaults.presetId,
    builtinId,
    builtinPath,
    builtinName,
    builtinType,
    builtinCanSyncSystem: Boolean(obj.builtinCanSyncSystem),
    customPath,
    customFileName:
      typeof obj.customFileName === "string" ? obj.customFileName : null,
    customKind,
    customCanSyncSystem: Boolean(obj.customCanSyncSystem),
    syncSystemWallpaper: Boolean(obj.syncSystemWallpaper),
    pauseOnFullscreen:
      typeof obj.pauseOnFullscreen === "boolean"
        ? obj.pauseOnFullscreen
        : true,
    dimOverlay:
      typeof obj.dimOverlay === "number"
        ? clampDimOverlay(obj.dimOverlay)
        : defaults.dimOverlay,
    particleStyle:
      typeof obj.particleStyle === "string" &&
      VALID_PARTICLE_STYLES.has(obj.particleStyle)
        ? (obj.particleStyle as ParticleStyle)
        : defaults.particleStyle,
  };
}

export function isSameWallpaper(
  a: WallpaperSettings,
  b: WallpaperSettings,
): boolean {
  return (
    a.mode === b.mode &&
    a.presetId === b.presetId &&
    a.builtinId === b.builtinId &&
    a.builtinPath === b.builtinPath &&
    a.builtinName === b.builtinName &&
    a.builtinType === b.builtinType &&
    a.builtinCanSyncSystem === b.builtinCanSyncSystem &&
    a.customPath === b.customPath &&
    a.customFileName === b.customFileName &&
    a.customKind === b.customKind &&
    a.customCanSyncSystem === b.customCanSyncSystem &&
    a.syncSystemWallpaper === b.syncSystemWallpaper &&
    a.pauseOnFullscreen === b.pauseOnFullscreen &&
    a.dimOverlay === b.dimOverlay &&
    a.particleStyle === b.particleStyle
  );
}
