import { create } from "zustand";
import { loadStoreData, saveStoreData } from "../lib/desktopBridge";

export type StickerStampId = "heart" | "star" | "cake" | "snowflake" | "flower";

export interface CalendarCheckIn {
  stamp?: StickerStampId;
  note: string;
  updatedAt: number;
}

export type PlanDotColor = "pink" | "green" | "blue" | "purple" | "yellow";

export interface PlanItem {
  id: string;
  title: string;
  color: PlanDotColor;
  stars: number; // 0..=5 in 0.5 increments
}

export type TodoTab = "today" | "longterm";

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  category: TodoTab;
  createdAt: number;
}

export type MemoPaperTheme = "cream" | "sakura" | "mint";

export interface MemoNote {
  id: string;
  title: string;
  content: string;
  theme: MemoPaperTheme;
  updatedAt: number;
}

export type WidgetId =
  | "calendar"
  | "todo"
  | "progress"
  | "memo"
  | "pomodoro"
  | "countdown";

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  opacity: number; // 0.35..=1
  visible: boolean;
}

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

export interface QuoteSettings {
  customText: string | null;
  hidden: boolean;
}

export interface PomodoroSettings {
  focusMinutes: number;
  breakMinutes: number;
  completedSessions: number;
}

export interface CountdownItem {
  id: string;
  title: string;
  targetDate: string; // YYYY-MM-DD
  color: PlanDotColor;
}

export interface JournalStoreData {
  version: 1;
  calendarCheckIns: Record<string, CalendarCheckIn>;
  plans: PlanItem[];
  todos: TodoItem[];
  memos: MemoNote[];
  activeMemoId: string;
  layouts: Record<WidgetId, WidgetLayout> | null;
  wallpaper: WallpaperSettings;
  quote: QuoteSettings;
  pomodoro: PomodoroSettings;
  countdowns: CountdownItem[];
}

export type SaveStatus = "idle" | "saving" | "saved" | "error";

export const GRID_SNAP = 16;
export const ALL_WIDGET_IDS: ReadonlyArray<WidgetId> = [
  "calendar",
  "todo",
  "progress",
  "memo",
  "pomodoro",
  "countdown",
];

export const CORE_WIDGET_IDS: ReadonlyArray<WidgetId> = [
  "calendar",
  "todo",
  "progress",
  "memo",
];

export const OPTIONAL_WIDGET_IDS: ReadonlyArray<WidgetId> = [
  "pomodoro",
  "countdown",
];

export const WIDGET_MIN_SIZE: Record<WidgetId, { w: number; h: number }> = {
  calendar: { w: 384, h: 320 },
  todo: { w: 288, h: 240 },
  progress: { w: 304, h: 224 },
  memo: { w: 304, h: 224 },
  pomodoro: { w: 240, h: 272 },
  countdown: { w: 240, h: 240 },
};

export const WIDGET_LABELS: Record<WidgetId, string> = {
  calendar: "月历",
  todo: "待办清单",
  progress: "计划进度",
  memo: "便利贴备忘",
  pomodoro: "热可可番茄钟",
  countdown: "重要倒数日",
};

const SAVE_DEBOUNCE_MS = 500;
const VALID_STAMPS: ReadonlySet<string> = new Set([
  "heart",
  "star",
  "cake",
  "snowflake",
  "flower",
]);
const VALID_PLAN_COLORS: ReadonlySet<string> = new Set([
  "pink",
  "green",
  "blue",
  "purple",
  "yellow",
]);
const VALID_MEMO_THEMES: ReadonlySet<string> = new Set([
  "cream",
  "sakura",
  "mint",
]);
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

function snapToGrid(value: number): number {
  return Math.round(value / GRID_SNAP) * GRID_SNAP;
}

function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0.35, Math.min(1, Math.round(value * 100) / 100));
}

function clampDimOverlay(value: number): number {
  if (!Number.isFinite(value)) return 0.08;
  return Math.max(0, Math.min(0.45, Math.round(value * 100) / 100));
}

function clampMinutes(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(1, Math.min(120, Math.round(value)));
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function clampStars(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const snapped = Math.round(value * 2) / 2;
  return Math.max(0, Math.min(5, snapped));
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function offsetDateKey(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return formatDateKey(d);
}

function isDateKey(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function computeDefaultLayouts(
  viewportW: number,
  viewportH: number,
): Record<WidgetId, WidgetLayout> {
  const safeW = Math.max(viewportW, 1024);
  const safeH = Math.max(viewportH, 680);
  const gap = 16;
  const startX = snapToGrid(safeW * 0.35 + 16);
  const rightMargin = 16;
  const areaW = Math.max(safeW - startX - rightMargin, 688);
  const topY = 96;
  const bottomMargin = 24;
  const areaH = Math.max(safeH - topY - bottomMargin, 512);

  const topRowH = snapToGrid((areaH - gap) * 0.56);
  const bottomRowH = Math.max(224, snapToGrid(areaH - gap - topRowH));

  const calendarW = Math.max(
    WIDGET_MIN_SIZE.calendar.w,
    snapToGrid((areaW - gap) * 0.58),
  );
  const todoW = Math.max(
    WIDGET_MIN_SIZE.todo.w,
    snapToGrid(areaW - gap - calendarW),
  );

  const halfW = Math.max(
    WIDGET_MIN_SIZE.progress.w,
    snapToGrid((areaW - gap) / 2),
  );
  const memoW = Math.max(
    WIDGET_MIN_SIZE.memo.w,
    snapToGrid(areaW - gap - halfW),
  );

  return {
    calendar: {
      x: startX,
      y: topY,
      w: calendarW,
      h: Math.max(WIDGET_MIN_SIZE.calendar.h, topRowH),
      opacity: 1,
      visible: true,
    },
    todo: {
      x: startX + calendarW + gap,
      y: topY,
      w: todoW,
      h: Math.max(WIDGET_MIN_SIZE.todo.h, topRowH),
      opacity: 1,
      visible: true,
    },
    progress: {
      x: startX,
      y: topY + Math.max(WIDGET_MIN_SIZE.calendar.h, topRowH) + gap,
      w: halfW,
      h: bottomRowH,
      opacity: 1,
      visible: true,
    },
    memo: {
      x: startX + halfW + gap,
      y: topY + Math.max(WIDGET_MIN_SIZE.calendar.h, topRowH) + gap,
      w: memoW,
      h: bottomRowH,
      opacity: 1,
      visible: true,
    },
    // Optional mini widgets default to hidden and tucked in the middle-left safe zone.
    pomodoro: {
      x: snapToGrid(Math.min(208, Math.max(16, startX - 272))),
      y: 144,
      w: 256,
      h: 304,
      opacity: 1,
      visible: false,
    },
    countdown: {
      x: snapToGrid(Math.min(208, Math.max(16, startX - 272))),
      y: 464,
      w: 256,
      h: 272,
      opacity: 1,
      visible: false,
    },
  };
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

export function createDefaultCountdowns(): CountdownItem[] {
  const nextYear = new Date().getFullYear() + 1;
  return [
    {
      id: "cd-1",
      title: "元旦小长假",
      targetDate: `${nextYear}-01-01`,
      color: "pink",
    },
    {
      id: "cd-2",
      title: "月末手账复盘日",
      targetDate: offsetDateKey(14),
      color: "blue",
    },
  ];
}

export function createDefaultData(): JournalStoreData {
  const now = Date.now();
  const todayKey = formatDateKey(new Date());
  return {
    version: 1,
    calendarCheckIns: {
      [todayKey]: {
        stamp: "star",
        note: "开启 CozyDesk 暖系手账桌面",
        updatedAt: now,
      },
    },
    plans: [
      { id: "plan-1", title: "阅读与笔记整理", color: "pink", stars: 3.5 },
      { id: "plan-2", title: "每日散步与喝水", color: "green", stars: 4 },
      { id: "plan-3", title: "Rust 桌面小工具打磨", color: "blue", stars: 2.5 },
    ],
    todos: [
      {
        id: "todo-1",
        text: "喝一杯温热的燕麦拿铁",
        done: false,
        category: "today",
        createdAt: now - 3000,
      },
      {
        id: "todo-2",
        text: "点击月历任意日期试试贴纸打卡",
        done: false,
        category: "today",
        createdAt: now - 2000,
      },
      {
        id: "todo-3",
        text: "整理桌面右侧手账角落",
        done: true,
        category: "today",
        createdAt: now - 1000,
      },
      {
        id: "todo-4",
        text: "完成本月手账复盘与照片打印",
        done: false,
        category: "longterm",
        createdAt: now - 500,
      },
    ],
    memos: [
      {
        id: "memo-1",
        title: "今日小纸条",
        content:
          "慢慢来，比较快。\n单击任意文字即可直接编辑，失焦或 500ms 后自动保存到本地 store.json。",
        theme: "cream",
        updatedAt: now,
      },
      {
        id: "memo-2",
        title: "灵感碎片",
        content: "• 想给书桌添一盏暖黄小台灯\n• 周末去买一卷樱花粉和纸胶带",
        theme: "sakura",
        updatedAt: now - 1000,
      },
    ],
    activeMemoId: "memo-1",
    layouts: null,
    wallpaper: createDefaultWallpaperSettings(),
    quote: {
      customText: null,
      hidden: false,
    },
    pomodoro: {
      focusMinutes: 25,
      breakMinutes: 5,
      completedSessions: 0,
    },
    countdowns: createDefaultCountdowns(),
  };
}

function normalizeLayoutMap(raw: unknown): Record<WidgetId, WidgetLayout> | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const fallback = computeDefaultLayouts(
    typeof window !== "undefined" ? window.innerWidth : 1920,
    typeof window !== "undefined" ? window.innerHeight : 1080,
  );
  const result = { ...fallback };
  let validCount = 0;

  for (const id of ALL_WIDGET_IDS) {
    const entry = obj[id];
    if (!entry || typeof entry !== "object") continue;
    const item = entry as Record<string, unknown>;
    if (
      typeof item.x !== "number" ||
      typeof item.y !== "number" ||
      typeof item.w !== "number" ||
      typeof item.h !== "number"
    ) {
      continue;
    }
    validCount += 1;
    result[id] = {
      x: snapToGrid(Math.max(0, item.x)),
      y: snapToGrid(Math.max(0, item.y)),
      w: Math.max(WIDGET_MIN_SIZE[id].w, snapToGrid(item.w)),
      h: Math.max(WIDGET_MIN_SIZE[id].h, snapToGrid(item.h)),
      opacity: typeof item.opacity === "number" ? clampOpacity(item.opacity) : 1,
      visible: typeof item.visible === "boolean" ? item.visible : fallback[id].visible,
    };
  }

  return validCount > 0 ? result : null;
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

function normalizeQuote(raw: unknown): QuoteSettings {
  if (!raw || typeof raw !== "object") {
    return { customText: null, hidden: false };
  }
  const obj = raw as Record<string, unknown>;
  return {
    customText:
      typeof obj.customText === "string" && obj.customText.trim().length > 0
        ? obj.customText.trim()
        : null,
    hidden: Boolean(obj.hidden),
  };
}

function normalizePomodoro(raw: unknown): PomodoroSettings {
  if (!raw || typeof raw !== "object") {
    return { focusMinutes: 25, breakMinutes: 5, completedSessions: 0 };
  }
  const obj = raw as Record<string, unknown>;
  return {
    focusMinutes: clampMinutes(Number(obj.focusMinutes), 25),
    breakMinutes: clampMinutes(Number(obj.breakMinutes), 5),
    completedSessions:
      typeof obj.completedSessions === "number" &&
      Number.isFinite(obj.completedSessions)
        ? Math.max(0, Math.floor(obj.completedSessions))
        : 0,
  };
}

function normalizeCountdowns(raw: unknown): CountdownItem[] {
  if (!Array.isArray(raw)) {
    return createDefaultCountdowns();
  }
  return raw
    .filter((item): item is Record<string, unknown> =>
      Boolean(item && typeof item === "object"),
    )
    .filter((item) => isDateKey(item.targetDate))
    .map((item) => ({
      id: typeof item.id === "string" && item.id ? item.id : makeId("cd"),
      title:
        typeof item.title === "string" && item.title.trim()
          ? item.title.trim()
          : "重要日子",
      targetDate: item.targetDate as string,
      color:
        typeof item.color === "string" && VALID_PLAN_COLORS.has(item.color)
          ? (item.color as PlanDotColor)
          : "pink",
    }));
}

export function normalizeLoadedData(raw: unknown): JournalStoreData {
  const defaults = createDefaultData();
  if (!raw || typeof raw !== "object") {
    return defaults;
  }

  const obj = raw as Record<string, unknown>;

  const calendarCheckIns: Record<string, CalendarCheckIn> = {};
  if (obj.calendarCheckIns && typeof obj.calendarCheckIns === "object") {
    for (const [key, value] of Object.entries(
      obj.calendarCheckIns as Record<string, unknown>,
    )) {
      if (!value || typeof value !== "object") continue;
      const entry = value as Record<string, unknown>;
      const stamp =
        typeof entry.stamp === "string" && VALID_STAMPS.has(entry.stamp)
          ? (entry.stamp as StickerStampId)
          : undefined;
      const note = typeof entry.note === "string" ? entry.note : "";
      const updatedAt =
        typeof entry.updatedAt === "number" ? entry.updatedAt : Date.now();
      if (stamp || note.trim().length > 0) {
        calendarCheckIns[key] = { stamp, note, updatedAt };
      }
    }
  } else {
    Object.assign(calendarCheckIns, defaults.calendarCheckIns);
  }

  const plans: PlanItem[] = Array.isArray(obj.plans)
    ? obj.plans
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          id: typeof item.id === "string" && item.id ? item.id : makeId("plan"),
          title:
            typeof item.title === "string" && item.title.trim()
              ? item.title.trim()
              : "未命名计划",
          color:
            typeof item.color === "string" && VALID_PLAN_COLORS.has(item.color)
              ? (item.color as PlanDotColor)
              : "pink",
          stars: typeof item.stars === "number" ? clampStars(item.stars) : 0,
        }))
    : defaults.plans;

  const todos: TodoItem[] = Array.isArray(obj.todos)
    ? obj.todos
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          id: typeof item.id === "string" && item.id ? item.id : makeId("todo"),
          text:
            typeof item.text === "string" && item.text.trim()
              ? item.text.trim()
              : "待办事项",
          done: Boolean(item.done),
          category: item.category === "longterm" ? "longterm" : "today",
          createdAt:
            typeof item.createdAt === "number" ? item.createdAt : Date.now(),
        }))
    : defaults.todos;

  const loadedMemos: MemoNote[] = Array.isArray(obj.memos)
    ? obj.memos
        .filter((item): item is Record<string, unknown> =>
          Boolean(item && typeof item === "object"),
        )
        .map((item) => ({
          id: typeof item.id === "string" && item.id ? item.id : makeId("memo"),
          title: typeof item.title === "string" ? item.title : "新便签",
          content: typeof item.content === "string" ? item.content : "",
          theme:
            typeof item.theme === "string" && VALID_MEMO_THEMES.has(item.theme)
              ? (item.theme as MemoPaperTheme)
              : "cream",
          updatedAt:
            typeof item.updatedAt === "number" ? item.updatedAt : Date.now(),
        }))
    : [];

  const memos = loadedMemos.length > 0 ? loadedMemos : defaults.memos;
  const activeMemoId =
    typeof obj.activeMemoId === "string" &&
    memos.some((m) => m.id === obj.activeMemoId)
      ? obj.activeMemoId
      : memos[0].id;

  return {
    version: 1,
    calendarCheckIns,
    plans,
    todos,
    memos,
    activeMemoId,
    layouts: normalizeLayoutMap(obj.layouts),
    wallpaper: normalizeWallpaper(obj.wallpaper),
    quote: normalizeQuote(obj.quote),
    pomodoro: normalizePomodoro(obj.pomodoro),
    countdowns: normalizeCountdowns(obj.countdowns),
  };
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let hasPendingWrite = false;

interface JournalStore extends JournalStoreData {
  hydrated: boolean;
  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  saveError: string | null;

  hydrate: () => Promise<void>;
  flushSave: () => Promise<void>;
  exportCurrentData: () => JournalStoreData;
  applyImportedBackup: (raw: unknown) => void;

  upsertCalendarCheckIn: (
    dateKey: string,
    payload: { stamp?: StickerStampId; note: string },
  ) => void;
  clearCalendarCheckIn: (dateKey: string) => void;

  addPlan: (title: string, color: PlanDotColor) => void;
  updatePlan: (
    id: string,
    patch: Partial<Pick<PlanItem, "title" | "color">>,
  ) => void;
  setPlanStars: (id: string, stars: number) => void;
  deletePlan: (id: string) => void;

  addTodo: (text: string, category: TodoTab) => void;
  toggleTodo: (id: string) => void;
  deleteTodo: (id: string) => void;

  addMemo: (theme?: MemoPaperTheme) => string;
  updateMemo: (
    id: string,
    patch: Partial<Pick<MemoNote, "title" | "content" | "theme">>,
  ) => void;
  deleteMemo: (id: string) => void;
  setActiveMemoId: (id: string) => void;

  ensureLayouts: (viewportW: number, viewportH: number) => void;
  updateWidgetLayout: (id: WidgetId, patch: Partial<WidgetLayout>) => void;
  resetLayouts: (viewportW: number, viewportH: number) => void;

  updateWallpaper: (patch: Partial<WallpaperSettings>) => void;
  updateQuote: (patch: Partial<QuoteSettings>) => void;

  updatePomodoro: (patch: Partial<PomodoroSettings>) => void;
  incrementPomodoroSessions: () => void;

  addCountdown: (title: string, targetDate: string, color: PlanDotColor) => void;
  deleteCountdown: (id: string) => void;
}

function pickData(state: JournalStore): JournalStoreData {
  return {
    version: 1,
    calendarCheckIns: state.calendarCheckIns,
    plans: state.plans,
    todos: state.todos,
    memos: state.memos,
    activeMemoId: state.activeMemoId,
    layouts: state.layouts,
    wallpaper: state.wallpaper,
    quote: state.quote,
    pomodoro: state.pomodoro,
    countdowns: state.countdowns,
  };
}

const initialDefaults = createDefaultData();

export const useJournalStore = create<JournalStore>((set, get) => {
  const persistNow = async () => {
    if (!get().hydrated) return;
    hasPendingWrite = false;
    set({ saveStatus: "saving", saveError: null });
    try {
      await saveStoreData(pickData(get()));
      set({ saveStatus: "saved", lastSavedAt: Date.now(), saveError: null });
    } catch (error) {
      set({
        saveStatus: "error",
        saveError: `保存失败：${String(error)}`,
      });
    }
  };

  const scheduleSave = () => {
    hasPendingWrite = true;
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
    }
    set({ saveStatus: "saving", saveError: null });
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void persistNow();
    }, SAVE_DEBOUNCE_MS);
  };

  return {
    ...initialDefaults,
    hydrated: false,
    saveStatus: "idle",
    lastSavedAt: null,
    saveError: null,

    hydrate: async () => {
      try {
        const loaded = await loadStoreData<unknown>();
        const normalized =
          loaded === null ? createDefaultData() : normalizeLoadedData(loaded);
        set({
          ...normalized,
          hydrated: true,
          saveStatus: loaded === null ? "idle" : "saved",
          saveError: null,
        });
        if (loaded === null) {
          scheduleSave();
        }
      } catch (error) {
        set({
          hydrated: true,
          saveStatus: "error",
          saveError: `读取本地数据失败：${String(error)}`,
        });
      }
    },

    flushSave: async () => {
      if (saveTimer !== null) {
        clearTimeout(saveTimer);
        saveTimer = null;
        await persistNow();
      } else if (hasPendingWrite) {
        await persistNow();
      }
    },

    exportCurrentData: () => pickData(get()),

    applyImportedBackup: (raw) => {
      const normalized = normalizeLoadedData(raw);
      set({
        ...normalized,
        hydrated: true,
        saveStatus: "saved",
        lastSavedAt: Date.now(),
        saveError: null,
      });
      scheduleSave();
    },

    upsertCalendarCheckIn: (dateKey, payload) => {
      const trimmed = payload.note.trim();
      set((state) => {
        const next = { ...state.calendarCheckIns };
        if (!payload.stamp && trimmed.length === 0) {
          delete next[dateKey];
        } else {
          next[dateKey] = {
            stamp: payload.stamp,
            note: trimmed,
            updatedAt: Date.now(),
          };
        }
        return { calendarCheckIns: next };
      });
      scheduleSave();
    },

    clearCalendarCheckIn: (dateKey) => {
      set((state) => {
        if (!(dateKey in state.calendarCheckIns)) return state;
        const next = { ...state.calendarCheckIns };
        delete next[dateKey];
        return { calendarCheckIns: next };
      });
      scheduleSave();
    },

    addPlan: (title, color) => {
      const trimmed = title.trim();
      if (!trimmed) return;
      const newPlan: PlanItem = {
        id: makeId("plan"),
        title: trimmed,
        color,
        stars: 0,
      };
      set((state) => ({ plans: [...state.plans, newPlan] }));
      scheduleSave();
    },

    updatePlan: (id, patch) => {
      set((state) => ({
        plans: state.plans.map((item) => {
          if (item.id !== id) return item;
          const nextTitle =
            patch.title !== undefined ? patch.title.trim() : item.title;
          return {
            ...item,
            title: nextTitle || item.title,
            color: patch.color ?? item.color,
          };
        }),
      }));
      scheduleSave();
    },

    setPlanStars: (id, stars) => {
      const nextStars = clampStars(stars);
      set((state) => ({
        plans: state.plans.map((item) =>
          item.id === id ? { ...item, stars: nextStars } : item,
        ),
      }));
      scheduleSave();
    },

    deletePlan: (id) => {
      set((state) => ({
        plans: state.plans.filter((item) => item.id !== id),
      }));
      scheduleSave();
    },

    addTodo: (text, category) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const item: TodoItem = {
        id: makeId("todo"),
        text: trimmed,
        done: false,
        category,
        createdAt: Date.now(),
      };
      set((state) => ({ todos: [item, ...state.todos] }));
      scheduleSave();
    },

    toggleTodo: (id) => {
      set((state) => ({
        todos: state.todos.map((item) =>
          item.id === id ? { ...item, done: !item.done } : item,
        ),
      }));
      scheduleSave();
    },

    deleteTodo: (id) => {
      set((state) => ({
        todos: state.todos.filter((item) => item.id !== id),
      }));
      scheduleSave();
    },

    addMemo: (theme = "cream") => {
      const id = makeId("memo");
      const newMemo: MemoNote = {
        id,
        title: "新便签",
        content: "",
        theme,
        updatedAt: Date.now(),
      };
      set((state) => ({
        memos: [...state.memos, newMemo],
        activeMemoId: id,
      }));
      scheduleSave();
      return id;
    },

    updateMemo: (id, patch) => {
      set((state) => ({
        memos: state.memos.map((memo) =>
          memo.id === id
            ? {
                ...memo,
                ...patch,
                updatedAt: Date.now(),
              }
            : memo,
        ),
      }));
      scheduleSave();
    },

    deleteMemo: (id) => {
      set((state) => {
        if (state.memos.length <= 1) return state;
        const remaining = state.memos.filter((memo) => memo.id !== id);
        const activeMemoId =
          state.activeMemoId === id ? remaining[0].id : state.activeMemoId;
        return { memos: remaining, activeMemoId };
      });
      scheduleSave();
    },

    setActiveMemoId: (id) => {
      set((state) => {
        if (!state.memos.some((m) => m.id === id)) return state;
        return { activeMemoId: id };
      });
      scheduleSave();
    },

    ensureLayouts: (viewportW, viewportH) => {
      if (get().layouts !== null) return;
      set({ layouts: computeDefaultLayouts(viewportW, viewportH) });
    },

    updateWidgetLayout: (id, patch) => {
      set((state) => {
        const base =
          state.layouts ??
          computeDefaultLayouts(
            typeof window !== "undefined" ? window.innerWidth : 1920,
            typeof window !== "undefined" ? window.innerHeight : 1080,
          );
        const current = base[id];
        const next: WidgetLayout = {
          x: patch.x !== undefined ? snapToGrid(Math.max(0, patch.x)) : current.x,
          y: patch.y !== undefined ? snapToGrid(Math.max(0, patch.y)) : current.y,
          w:
            patch.w !== undefined
              ? Math.max(WIDGET_MIN_SIZE[id].w, snapToGrid(patch.w))
              : current.w,
          h:
            patch.h !== undefined
              ? Math.max(WIDGET_MIN_SIZE[id].h, snapToGrid(patch.h))
              : current.h,
          opacity:
            patch.opacity !== undefined
              ? clampOpacity(patch.opacity)
              : current.opacity,
          visible:
            patch.visible !== undefined ? patch.visible : current.visible,
        };
        return { layouts: { ...base, [id]: next } };
      });
      scheduleSave();
    },

    resetLayouts: (viewportW, viewportH) => {
      set({ layouts: computeDefaultLayouts(viewportW, viewportH) });
      scheduleSave();
    },

    updateWallpaper: (patch) => {
      set((state) => ({
        wallpaper: {
          ...state.wallpaper,
          ...patch,
          dimOverlay:
            patch.dimOverlay !== undefined
              ? clampDimOverlay(patch.dimOverlay)
              : state.wallpaper.dimOverlay,
        },
      }));
      scheduleSave();
    },

    updateQuote: (patch) => {
      set((state) => ({
        quote: {
          ...state.quote,
          ...patch,
          customText:
            patch.customText !== undefined
              ? patch.customText?.trim() || null
              : state.quote.customText,
        },
      }));
      scheduleSave();
    },

    updatePomodoro: (patch) => {
      set((state) => ({
        pomodoro: {
          focusMinutes:
            patch.focusMinutes !== undefined
              ? clampMinutes(patch.focusMinutes, state.pomodoro.focusMinutes)
              : state.pomodoro.focusMinutes,
          breakMinutes:
            patch.breakMinutes !== undefined
              ? clampMinutes(patch.breakMinutes, state.pomodoro.breakMinutes)
              : state.pomodoro.breakMinutes,
          completedSessions:
            patch.completedSessions !== undefined
              ? Math.max(0, Math.floor(patch.completedSessions))
              : state.pomodoro.completedSessions,
        },
      }));
      scheduleSave();
    },

    incrementPomodoroSessions: () => {
      set((state) => ({
        pomodoro: {
          ...state.pomodoro,
          completedSessions: state.pomodoro.completedSessions + 1,
        },
      }));
      scheduleSave();
    },

    addCountdown: (title, targetDate, color) => {
      const trimmed = title.trim();
      if (!trimmed || !isDateKey(targetDate)) return;
      const item: CountdownItem = {
        id: makeId("cd"),
        title: trimmed,
        targetDate,
        color,
      };
      set((state) => ({ countdowns: [...state.countdowns, item] }));
      scheduleSave();
    },

    deleteCountdown: (id) => {
      set((state) => ({
        countdowns: state.countdowns.filter((item) => item.id !== id),
      }));
      scheduleSave();
    },
  };
});
