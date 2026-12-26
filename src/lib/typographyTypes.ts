import type { CSSProperties } from "react";

export type TextShadowMode = "none" | "soft-light" | "soft-dark";

export type TypographyTargetId =
  | "calendar"
  | "todo"
  | "progress"
  | "memo"
  | "pomodoro"
  | "countdown"
  | "schedule"
  | "quote";

export const ALL_TYPOGRAPHY_TARGETS: ReadonlyArray<TypographyTargetId> = [
  "calendar",
  "todo",
  "progress",
  "memo",
  "quote",
  "pomodoro",
  "countdown",
  "schedule",
];

export const TYPOGRAPHY_TARGET_LABELS: Record<TypographyTargetId, string> = {
  calendar: "月历",
  todo: "待办清单",
  progress: "计划进度",
  memo: "便利贴备忘",
  pomodoro: "热可可番茄钟",
  countdown: "重要倒数日",
  schedule: "今日日程",
  quote: "每日语录",
};

export interface ModuleFontColors {
  primary?: string;
  secondary?: string;
  accent?: string;
}

export interface CalendarHighlightColors {
  holiday: string;
  weekend: string;
  solarTerm: string;
  todayText: string;
  todayRing: string;
  workdayTag: string;
}

export interface TypographySettings {
  global: {
    primary: string;
    secondary: string;
    accent: string;
  };
  textShadow: TextShadowMode;
  modules: Partial<Record<TypographyTargetId, ModuleFontColors>>;
  calendar: CalendarHighlightColors;
}

export interface TypographyPreset {
  id: string;
  name: string;
  desc: string;
  previewBg: string;
  global: TypographySettings["global"];
  textShadow: TextShadowMode;
  calendar: CalendarHighlightColors;
}

export const QUICK_COLOR_SWATCHES: ReadonlyArray<{
  hex: string;
  label: string;
}> = [
  { hex: "#FAF5EE", label: "霜白" },
  { hex: "#FFF1D6", label: "奶油金" },
  { hex: "#FFE082", label: "暖阳黄" },
  { hex: "#F7B2B7", label: "樱花粉" },
  { hex: "#FF8A80", label: "亮珊瑚" },
  { hex: "#7FD4FF", label: "冰晴蓝" },
  { hex: "#5C4638", label: "暖可可" },
  { hex: "#9B8374", label: "拿铁棕" },
  { hex: "#D66D67", label: "珊瑚红" },
  { hex: "#6A9AC4", label: "晴空蓝" },
  { hex: "#2F1F18", label: "浓缩咖" },
  { hex: "#1E354D", label: "黛青蓝" },
];

export const DEFAULT_TYPOGRAPHY_SETTINGS: TypographySettings = {
  global: {
    primary: "#5C4638",
    secondary: "#9B8374",
    accent: "#E8989A",
  },
  textShadow: "none",
  modules: {},
  calendar: {
    holiday: "#D66D67",
    weekend: "#D66D67",
    solarTerm: "#6A9AC4",
    todayText: "#D66D67",
    todayRing: "#E8989A",
    workdayTag: "#9B8374",
  },
};

export const TYPOGRAPHY_PRESETS: ReadonlyArray<TypographyPreset> = [
  {
    id: "warm-default",
    name: "暖系原色",
    desc: "浅纸与暖粉壁纸",
    previewBg: "linear-gradient(135deg, #FDF6E9 0%, #F5DCD6 100%)",
    global: { ...DEFAULT_TYPOGRAPHY_SETTINGS.global },
    textShadow: "none",
    calendar: { ...DEFAULT_TYPOGRAPHY_SETTINGS.calendar },
  },
  {
    id: "starry-frost",
    name: "星夜霜白",
    desc: "深色/夜景动态壁纸",
    previewBg: "linear-gradient(135deg, #2B2433 0%, #463A4E 100%)",
    global: {
      primary: "#FAF5EE",
      secondary: "#DFD5CB",
      accent: "#F7B2B7",
    },
    textShadow: "soft-dark",
    calendar: {
      holiday: "#FF8A80",
      weekend: "#FFB3AB",
      solarTerm: "#7FD4FF",
      todayText: "#FFE082",
      todayRing: "#FFD166",
      workdayTag: "#E2D9CE",
    },
  },
  {
    id: "espresso-contrast",
    name: "浓咖醒目",
    desc: "浅色/粉白高亮壁纸",
    previewBg: "linear-gradient(135deg, #FFF7F4 0%, #F2D7D5 100%)",
    global: {
      primary: "#2F1F18",
      secondary: "#5E463A",
      accent: "#C84B5B",
    },
    textShadow: "soft-light",
    calendar: {
      holiday: "#C93B3B",
      weekend: "#B84A39",
      solarTerm: "#1E6FA8",
      todayText: "#C93B3B",
      todayRing: "#D95D67",
      workdayTag: "#5E463A",
    },
  },
  {
    id: "mist-azure",
    name: "青岚清透",
    desc: "冷蓝/雨景/冰雪壁纸",
    previewBg: "linear-gradient(135deg, #E3F0F8 0%, #C6DCEB 100%)",
    global: {
      primary: "#1E354D",
      secondary: "#486581",
      accent: "#2F7EC2",
    },
    textShadow: "soft-light",
    calendar: {
      holiday: "#D64550",
      weekend: "#C96A4B",
      solarTerm: "#1D7F6B",
      todayText: "#D64550",
      todayRing: "#2F7EC2",
      workdayTag: "#486581",
    },
  },
  {
    id: "forest-matcha",
    name: "森系抹茶",
    desc: "森林/绿野治愈壁纸",
    previewBg: "linear-gradient(135deg, #E6F0E6 0%, #C8DBC6 100%)",
    global: {
      primary: "#243A2E",
      secondary: "#4D6958",
      accent: "#3B8A61",
    },
    textShadow: "soft-light",
    calendar: {
      holiday: "#D4554E",
      weekend: "#C66D3B",
      solarTerm: "#2B7A9E",
      todayText: "#D4554E",
      todayRing: "#3B8A61",
      workdayTag: "#4D6958",
    },
  },
  {
    id: "amber-glow",
    name: "琥珀暖金",
    desc: "暗暖/晚霞/赛博壁纸",
    previewBg: "linear-gradient(135deg, #3D272B 0%, #6D423A 100%)",
    global: {
      primary: "#FFF1D6",
      secondary: "#E3C9A4",
      accent: "#FFBD59",
    },
    textShadow: "soft-dark",
    calendar: {
      holiday: "#FF7B7B",
      weekend: "#FFA463",
      solarTerm: "#6CE5E8",
      todayText: "#FFE27A",
      todayRing: "#FFBD59",
      workdayTag: "#E3C9A4",
    },
  },
];

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

const VALID_SHADOW_MODES: ReadonlySet<string> = new Set([
  "none",
  "soft-light",
  "soft-dark",
]);

export function createDefaultTypographySettings(): TypographySettings {
  return {
    global: { ...DEFAULT_TYPOGRAPHY_SETTINGS.global },
    textShadow: DEFAULT_TYPOGRAPHY_SETTINGS.textShadow,
    modules: {},
    calendar: { ...DEFAULT_TYPOGRAPHY_SETTINGS.calendar },
  };
}

export function normalizeHexColor(raw: unknown, fallback: string): string {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (HEX_COLOR_RE.test(trimmed)) {
      return trimmed.toUpperCase();
    }
  }
  return fallback.toUpperCase();
}

export function normalizeOptionalHexColor(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (HEX_COLOR_RE.test(trimmed)) {
    return trimmed.toUpperCase();
  }
  return undefined;
}

export function hasModuleOverride(override?: ModuleFontColors): boolean {
  if (!override) return false;
  return Boolean(override.primary || override.secondary || override.accent);
}

export function normalizeTypography(raw: unknown): TypographySettings {
  const defaults = createDefaultTypographySettings();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;
  const rawGlobal =
    obj.global && typeof obj.global === "object"
      ? (obj.global as Record<string, unknown>)
      : {};
  const rawCalendar =
    obj.calendar && typeof obj.calendar === "object"
      ? (obj.calendar as Record<string, unknown>)
      : {};
  const rawModules =
    obj.modules && typeof obj.modules === "object"
      ? (obj.modules as Record<string, unknown>)
      : {};

  const modules: Partial<Record<TypographyTargetId, ModuleFontColors>> = {};
  for (const target of ALL_TYPOGRAPHY_TARGETS) {
    const entry = rawModules[target];
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    const primary = normalizeOptionalHexColor(item.primary);
    const secondary = normalizeOptionalHexColor(item.secondary);
    const accent = normalizeOptionalHexColor(item.accent);
    if (primary || secondary || accent) {
      const normalized: ModuleFontColors = {};
      if (primary) normalized.primary = primary;
      if (secondary) normalized.secondary = secondary;
      if (accent) normalized.accent = accent;
      modules[target] = normalized;
    }
  }

  return {
    global: {
      primary: normalizeHexColor(rawGlobal.primary, defaults.global.primary),
      secondary: normalizeHexColor(
        rawGlobal.secondary,
        defaults.global.secondary,
      ),
      accent: normalizeHexColor(rawGlobal.accent, defaults.global.accent),
    },
    textShadow:
      typeof obj.textShadow === "string" &&
      VALID_SHADOW_MODES.has(obj.textShadow)
        ? (obj.textShadow as TextShadowMode)
        : defaults.textShadow,
    modules,
    calendar: {
      holiday: normalizeHexColor(
        rawCalendar.holiday,
        defaults.calendar.holiday,
      ),
      weekend: normalizeHexColor(
        rawCalendar.weekend,
        defaults.calendar.weekend,
      ),
      solarTerm: normalizeHexColor(
        rawCalendar.solarTerm,
        defaults.calendar.solarTerm,
      ),
      todayText: normalizeHexColor(
        rawCalendar.todayText,
        defaults.calendar.todayText,
      ),
      todayRing: normalizeHexColor(
        rawCalendar.todayRing,
        defaults.calendar.todayRing,
      ),
      workdayTag: normalizeHexColor(
        rawCalendar.workdayTag,
        defaults.calendar.workdayTag,
      ),
    },
  };
}

export function isSameTypography(
  a: TypographySettings,
  b: TypographySettings,
): boolean {
  if (
    a.global.primary !== b.global.primary ||
    a.global.secondary !== b.global.secondary ||
    a.global.accent !== b.global.accent ||
    a.textShadow !== b.textShadow ||
    a.calendar.holiday !== b.calendar.holiday ||
    a.calendar.weekend !== b.calendar.weekend ||
    a.calendar.solarTerm !== b.calendar.solarTerm ||
    a.calendar.todayText !== b.calendar.todayText ||
    a.calendar.todayRing !== b.calendar.todayRing ||
    a.calendar.workdayTag !== b.calendar.workdayTag
  ) {
    return false;
  }

  for (const target of ALL_TYPOGRAPHY_TARGETS) {
    const am = a.modules[target];
    const bm = b.modules[target];
    if (
      am?.primary !== bm?.primary ||
      am?.secondary !== bm?.secondary ||
      am?.accent !== bm?.accent
    ) {
      return false;
    }
  }

  return true;
}

export function resolveModuleFontColors(
  global: TypographySettings["global"],
  override?: ModuleFontColors,
): { primary: string; secondary: string; accent: string } {
  return {
    primary: override?.primary ?? global.primary,
    secondary: override?.secondary ?? global.secondary,
    accent: override?.accent ?? global.accent,
  };
}

export function getTextShadowCss(mode: TextShadowMode): string {
  switch (mode) {
    case "soft-light":
      return "0 1px 2px rgba(253, 246, 233, 0.92), 0 0 8px rgba(253, 246, 233, 0.65)";
    case "soft-dark":
      return "0 1px 3px rgba(43, 31, 25, 0.85), 0 0 8px rgba(43, 31, 25, 0.55)";
    case "none":
    default:
      return "none";
  }
}

export function buildModuleTypographyStyle(params: {
  target: TypographyTargetId;
  global: TypographySettings["global"];
  textShadow: TextShadowMode;
  override?: ModuleFontColors;
  calendar?: CalendarHighlightColors | null;
  surfaceAlpha?: number;
  wallpaperLight?: number | null;
}): CSSProperties {
  const { target, global, textShadow, override, calendar, surfaceAlpha } =
    params;
  const light = params.wallpaperLight;
  const alpha = surfaceAlpha ?? 1;
  // Account for the cream card over the image; explicit module choices still win.
  const palette = light == null ? global
    : light * (1 - alpha) + 0.96 * alpha < 0.54
      ? { primary: "#FFF9EA", secondary: "#FFECCD", accent: "#FFD599" }
      : { primary: "#53382F", secondary: "#705043", accent: "#AD4345" };
  const resolved = resolveModuleFontColors(palette, override);

  const vars: Record<string, string> = {
    "--cozy-cocoa": resolved.primary,
    "--cozy-latte": resolved.secondary,
    "--cozy-mod-accent": resolved.accent,
    "--cozy-widget-text-shadow": getTextShadowCss(textShadow),
  };

  if (
    override?.accent !== undefined ||
    resolved.accent !== DEFAULT_TYPOGRAPHY_SETTINGS.global.accent
  ) {
    vars["--cozy-custom-accent"] = resolved.accent;
  }

  if (surfaceAlpha !== undefined) {
    vars["--cozy-surface-alpha"] = String(surfaceAlpha);
  }

  if (target === "calendar" && calendar) {
    vars["--cozy-cal-holiday"] = calendar.holiday;
    vars["--cozy-cal-weekend"] = calendar.weekend;
    vars["--cozy-cal-solar"] = calendar.solarTerm;
    vars["--cozy-cal-today-text"] = calendar.todayText;
    vars["--cozy-cal-today-ring"] = calendar.todayRing;
    vars["--cozy-cal-workday"] = calendar.workdayTag;
  }

  return vars as CSSProperties;
}
