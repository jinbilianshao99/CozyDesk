import type { BuiltinWallpaper } from "./desktopBridge";
import type { WallpaperPlan, WallpaperPresetId, WallpaperSettings } from "./wallpaperTypes";

export const PRESET_LIST: ReadonlyArray<{
  id: WallpaperPresetId;
  name: string;
  desc: string;
  swatch: string;
}> = [
  {
    id: "warm-winter",
    name: "暖冬奶油粉",
    desc: "奶油米与暖粉雪丘",
    swatch: "linear-gradient(135deg, #FDF6E9 0%, #F3D9D4 60%, #EBCBC4 100%)",
  },
  {
    id: "spring-sakura",
    name: "春日樱花米",
    desc: "樱花粉与浅雾鼠尾草",
    swatch: "linear-gradient(135deg, #FDF6E9 0%, #F5D6D3 52%, #E3EDE2 100%)",
  },
  {
    id: "starry-latte",
    name: "晚安拿铁星夜",
    desc: "可可拿铁与微光弯月",
    swatch: "linear-gradient(135deg, #6E5748 0%, #9B7A67 58%, #D7B4A0 100%)",
  },
];

export interface Choice {
  id: string;
  name: string;
  patch: Partial<WallpaperSettings>;
}

export function wallpaperChoices(library: BuiltinWallpaper[], customName: string | null): Choice[] {
  const choices: Choice[] = PRESET_LIST.map(({ id, name }) => ({
    id: "preset:" + id, name, patch: { mode: "preset", presetId: id },
  }));
  for (const item of library) {
    choices.push({
      id: item.id, name: item.name + (item.type === "video" ? " · 动态" : " · 静态"),
      patch: {
        mode: "builtin", builtinId: item.id, builtinPath: item.path,
        builtinName: item.name, builtinType: item.type, builtinCanSyncSystem: item.canSyncSystem,
      },
    });
  }
  if (customName) choices.push({ id: "custom", name: "自定义 · " + customName, patch: { mode: "custom" } });
  return choices;
}

function localBoundary(now: Date, clock: string): number {
  const [h, m] = clock.split(":").map(Number);
  const next = new Date(now);
  next.setHours(h, m, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime();
}

// Persist IDs only. Resolve paths from the current machine's catalog.
export function scheduledWallpaper(plan: WallpaperPlan, choices: Choice[], now: Date) {
  const lookup = (id: string) => choices.find((item) => item.id === id);
  if (plan.mode === "dayNight") {
    const day = localBoundary(now, plan.dayTime);
    const night = localBoundary(now, plan.nightTime);
    const isDay = night < day;
    return {
      choice: lookup(isDay ? plan.dayId : plan.nightId) ?? choices[isDay ? 0 : 2],
      next: Math.min(day, night),
    };
  }
  const selected = plan.favorites.map(lookup).filter((item): item is Choice => !!item);
  const pool = selected.length >= 2 ? selected : choices.slice(0, PRESET_LIST.length);
  const step = plan.interval * 60000;
  const elapsed = Math.max(0, now.getTime() - plan.startedAt);
  return {
    choice: pool[Math.floor(elapsed / step) % pool.length],
    next: now.getTime() + step - (elapsed % step),
  };
}
