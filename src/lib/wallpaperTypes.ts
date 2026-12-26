export type WallpaperMode = "transparent" | "preset" | "builtin" | "custom";
export type BuiltinWallpaperType = "static" | "video";
export type WallpaperPresetId =
  | "warm-winter"
  | "spring-sakura"
  | "starry-latte";
export type ParticleStyle = "snow" | "stardust" | "petals";

export interface WallpaperPlan {
  mode: "off" | "rotate" | "dayNight";
  interval: number;
  startedAt: number;
  dayTime: string;
  nightTime: string;
  dayId: string;
  nightId: string;
  favorites: string[];
}

export const ROTATION_MINUTES = [5, 15, 30, 60, 180, 360];
const validClock = (value: unknown): value is string =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export function normalizePlan(raw: unknown): WallpaperPlan {
  const plan = raw && typeof raw === "object" ? raw as Partial<WallpaperPlan> : {};
  const dayTime = validClock(plan.dayTime) ? plan.dayTime : "07:00";
  const nightTime = validClock(plan.nightTime) ? plan.nightTime : "19:00";
  const validId = (id: unknown): id is string =>
    typeof id === "string" && id.length <= 320 && /^(preset:|builtin:|custom$)/.test(id);
  return {
    mode: plan.mode === "rotate" || plan.mode === "dayNight" ? plan.mode : "off",
    interval: plan.interval && ROTATION_MINUTES.includes(plan.interval) ? plan.interval : 30,
    startedAt: typeof plan.startedAt === "number" && Number.isSafeInteger(plan.startedAt) &&
      plan.startedAt >= 0 && plan.startedAt <= Date.now() ? plan.startedAt : 0,
    dayTime,
    nightTime: nightTime !== dayTime ? nightTime : dayTime === "19:00" ? "07:00" : "19:00",
    dayId: validId(plan.dayId) ? plan.dayId : "preset:warm-winter",
    nightId: validId(plan.nightId) ? plan.nightId : "preset:starry-latte",
    favorites: Array.isArray(plan.favorites)
      ? [...new Set(plan.favorites.slice(0, 128).filter(validId))] : [],
  };
}

export interface WallpaperSettings {
  plan: WallpaperPlan;
  autoInk: boolean;
  spanMonitors: boolean;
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
    plan: normalizePlan(null),
    autoInk: false,
    spanMonitors: false,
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
    plan: normalizePlan(obj.plan),
    autoInk: obj.autoInk === true,
    spanMonitors: obj.spanMonitors === true,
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
    a.autoInk === b.autoInk &&
    a.spanMonitors === b.spanMonitors &&
    (a.plan === b.plan || (a.plan.mode === b.plan.mode &&
      a.plan.interval === b.plan.interval && a.plan.startedAt === b.plan.startedAt &&
      a.plan.dayTime === b.plan.dayTime && a.plan.nightTime === b.plan.nightTime &&
      a.plan.dayId === b.plan.dayId && a.plan.nightId === b.plan.nightId &&
      a.plan.favorites.length === b.plan.favorites.length &&
      a.plan.favorites.every((id, i) => id === b.plan.favorites[i]))) &&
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
