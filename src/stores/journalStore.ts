import { create } from "zustand";
import { loadStoreData, restoreStoreBackup, saveStoreData } from "../lib/desktopBridge";
import {
  computeNextRepeatDate,
  parseDateKey,
  isValidTimeHHMM,
} from "../lib/smartTodoUtils";
import { normalizeCare, type CareSettings } from "../lib/care";
import { formatLocalDateKey } from "../lib/smartTodoParser";
import {
  DEFAULT_TYPOGRAPHY_SETTINGS,
  TYPOGRAPHY_PRESETS,
  createDefaultTypographySettings,
  isSameTypography,
  normalizeHexColor,
  normalizeOptionalHexColor,
  normalizeTypography,
  type CalendarHighlightColors,
  type ModuleFontColors,
  type TextShadowMode,
  type TypographySettings,
  type TypographyTargetId,
} from "../lib/typographyTypes";
import {
  clampDimOverlay,
  createDefaultWallpaperSettings,
  isSameWallpaper,
  normalizeWallpaper,
  type BuiltinWallpaperType,
  type ParticleStyle,
  type WallpaperMode,
  type WallpaperPresetId,
  type WallpaperSettings,
} from "../lib/wallpaperTypes";

export {
  createDefaultTypographySettings,
  createDefaultWallpaperSettings,
  normalizeTypography,
  normalizeWallpaper,
  type BuiltinWallpaperType,
  type CalendarHighlightColors,
  type ModuleFontColors,
  type ParticleStyle,
  type TextShadowMode,
  type TypographySettings,
  type TypographyTargetId,
  type WallpaperMode,
  type WallpaperPresetId,
  type WallpaperSettings,
};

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
export type TodoPriority = "urgent" | "important" | "normal";
export type TodoRepeatRule = "none" | "daily" | "weekdays" | "weekly" | "monthly";

export interface TodoSubtask {
  id: string;
  text: string;
  done: boolean;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  category: TodoTab;
  createdAt: number;
  priority?: TodoPriority;
  dueDate?: string | null;
  dueTime?: string | null;
  remindAt?: string | null;
  reminderEnabled?: boolean;
  lastRemindedKey?: string | null;
  repeat?: TodoRepeatRule;
  repeatWeekday?: number | null;
  repeatMonthDay?: number | null;
  successorCreated?: boolean;
  tag?: string | null;
  subtasks?: TodoSubtask[];
  completedAt?: number | null;
  sortOrder?: number;
}

export type TodoInputExtras = Partial<
  Pick<
    TodoItem,
    | "priority"
    | "dueDate"
    | "dueTime"
    | "remindAt"
    | "reminderEnabled"
    | "repeat"
    | "repeatWeekday"
    | "repeatMonthDay"
    | "tag"
    | "subtasks"
  >
>;

export interface TodoSettings {
  customTags: string[];
  autoPostpone: boolean;
}

export const DEFAULT_TODO_TAGS: ReadonlyArray<string> = [
  "工作",
  "学习",
  "生活",
  "购物",
];

export interface ScheduleItem {
  id: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime?: string | null;
  title: string;
  color: PlanDotColor;
  done?: boolean;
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
  | "countdown"
  | "schedule";

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  opacity: number; // 0..=1
  visible: boolean;
}

export interface QuoteSettings {
  customText: string | null;
  hidden: boolean;
  opacity: number; // 0..=1
}

export interface PomodoroSettings {
  focusMinutes: number;
  breakMinutes: number;
  completedSessions: number;
  dailyMinutes: Record<string, number>;
  timer?: {
    phase: "focus" | "break";
    endsAt: number | null;
    remainingMs: number;
    todoId?: string;
  };
}

export interface CountdownItem {
  id: string;
  title: string;
  targetDate: string; // YYYY-MM-DD
  color: PlanDotColor;
}

export type TrashKind = "todo" | "memo" | "plan" | "countdown" | "schedule";

export interface TrashItem {
  id: string;
  kind: TrashKind;
  title: string;
  deletedAt: number;
  payload: TodoItem | MemoNote | PlanItem | CountdownItem | ScheduleItem;
}

export interface BackupConfig {
  customDir: string | null;
}

export type ShortcutActionId =
  | "quickCapture"
  | "newMemo"
  | "newTodo"
  | "toggleFocus"
  | "toggleHideWidgets"
  | "toggleClickThrough";

export interface ShortcutSettings {
  enabled: boolean;
  bindings: Record<ShortcutActionId, string>;
}

export const DEFAULT_SHORTCUT_SETTINGS: ShortcutSettings = {
  enabled: true,
  bindings: {
    quickCapture: "Alt+Space",
    newMemo: "Ctrl+Alt+N",
    newTodo: "Ctrl+Alt+T",
    toggleFocus: "Ctrl+Alt+F",
    toggleHideWidgets: "Ctrl+Alt+H",
    toggleClickThrough: "Ctrl+Alt+L",
  },
};

export const TRASH_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_UNDO_STEPS = 40;
const COALESCE_WINDOW_MS = 1200;

export interface UpdaterSettings {
  autoCheck: boolean;
  skippedVersion: string | null;
  mirrorPrefix: string;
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
  typography: TypographySettings;
  updater: UpdaterSettings;
  onboardingCompleted: boolean;
  trash: TrashItem[];
  careReminders: CareSettings;
  backupConfig: BackupConfig;
  shortcuts: ShortcutSettings;
  todoSettings: TodoSettings;
  scheduleItems: ScheduleItem[];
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
  "schedule",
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
  "schedule",
];

export const WIDGET_MIN_SIZE: Record<WidgetId, { w: number; h: number }> = {
  calendar: { w: 384, h: 320 },
  todo: { w: 288, h: 240 },
  progress: { w: 304, h: 224 },
  memo: { w: 304, h: 224 },
  pomodoro: { w: 240, h: 272 },
  countdown: { w: 240, h: 240 },
  schedule: { w: 256, h: 272 },
};

export const WIDGET_LABELS: Record<WidgetId, string> = {
  calendar: "月历",
  todo: "待办清单",
  progress: "计划进度",
  memo: "便利贴备忘",
  pomodoro: "热可可番茄钟",
  countdown: "重要倒数日",
  schedule: "今日日程",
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

function snapToGrid(value: number): number {
  return Math.round(value / GRID_SNAP) * GRID_SNAP;
}

function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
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

// Moving an occurrence should not redefine the whole recurrence.
function moveOccurrence(todo: TodoItem, date: string): TodoItem {
  const prior = todo.dueDate && parseDateKey(todo.dueDate);
  const next = { ...todo, dueDate: date, lastRemindedKey: null };
  if (prior && todo.repeat === "monthly") next.repeatMonthDay ??= prior.getDate();
  if (prior && todo.repeat === "weekly") next.repeatWeekday ??= prior.getDay();
  return next;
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
    schedule: {
      x: snapToGrid(Math.min(208, Math.max(16, startX - 288))),
      y: 160,
      w: 272,
      h: 352,
      opacity: 1,
      visible: false,
    },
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
      opacity: 1,
    },
    pomodoro: {
      focusMinutes: 25,
      breakMinutes: 5,
      completedSessions: 0,
      dailyMinutes: {},
    },
    countdowns: createDefaultCountdowns(),
    typography: createDefaultTypographySettings(),
    updater: {
      autoCheck: true,
      skippedVersion: null,
      mirrorPrefix: "",
    },
    onboardingCompleted: false,
    trash: [],
    careReminders: normalizeCare(),
    backupConfig: { customDir: null },
    shortcuts: {
      enabled: DEFAULT_SHORTCUT_SETTINGS.enabled,
      bindings: { ...DEFAULT_SHORTCUT_SETTINGS.bindings },
    },
    todoSettings: {
      customTags: [...DEFAULT_TODO_TAGS],
      autoPostpone: false,
    },
    scheduleItems: [],
  };
}

function normalizeUpdater(raw: unknown): UpdaterSettings {
  if (!raw || typeof raw !== "object") {
    return { autoCheck: true, skippedVersion: null, mirrorPrefix: "" };
  }
  const obj = raw as Record<string, unknown>;
  const autoCheck = typeof obj.autoCheck === "boolean" ? obj.autoCheck : true;
  const skippedVersion =
    typeof obj.skippedVersion === "string" && obj.skippedVersion.trim()
      ? obj.skippedVersion.trim()
      : null;
  const rawMirror =
    typeof obj.mirrorPrefix === "string" ? obj.mirrorPrefix.trim() : "";
  const mirrorPrefix = rawMirror.startsWith("https://")
    ? rawMirror.endsWith("/")
      ? rawMirror
      : `${rawMirror}/`
    : "";
  return { autoCheck, skippedVersion, mirrorPrefix };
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

function normalizeQuote(raw: unknown): QuoteSettings {
  if (!raw || typeof raw !== "object") {
    return { customText: null, hidden: false, opacity: 1 };
  }
  const obj = raw as Record<string, unknown>;
  return {
    customText:
      typeof obj.customText === "string" && obj.customText.trim().length > 0
        ? obj.customText.trim()
        : null,
    hidden: Boolean(obj.hidden),
    opacity: typeof obj.opacity === "number" ? clampOpacity(obj.opacity) : 1,
  };
}

function normalizePomodoro(raw: unknown): PomodoroSettings {
  const obj = (raw ?? {}) as Partial<PomodoroSettings>;
  const daily = obj.dailyMinutes;
  const settings: PomodoroSettings = {
    focusMinutes: clampMinutes(Number(obj.focusMinutes), 25),
    breakMinutes: clampMinutes(Number(obj.breakMinutes), 5),
    completedSessions: typeof obj.completedSessions === "number" && Number.isSafeInteger(obj.completedSessions)
      ? Math.max(0, obj.completedSessions) : 0,
    dailyMinutes: daily && typeof daily === "object"
      ? Object.fromEntries(Object.entries(daily)
          .filter(([date, minutes]) => isDateKey(date) && Number.isSafeInteger(minutes) && minutes > 0)
          .sort(([a], [b]) => a.localeCompare(b)).slice(-365))
      : {},
  };
  const timer = obj.timer;
  if (timer && (timer.phase === "break" || timer.phase === "focus")) {
    const max = (timer.phase === "focus" ? settings.focusMinutes : settings.breakMinutes) * 60000;
    const { endsAt, remainingMs, phase, todoId } = timer;
    if (Number.isFinite(remainingMs) && remainingMs > 0 && remainingMs <= max &&
        (endsAt === null || (Number.isSafeInteger(endsAt) && endsAt > 0 && endsAt <= Date.now() + max))) {
      settings.timer = { phase, endsAt, remainingMs, todoId: typeof todoId === "string" ? todoId : undefined };
    }
  }
  return settings;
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

function pruneExpiredTrash(items: TrashItem[], now = Date.now()): TrashItem[] {
  return items.filter((item) => now - item.deletedAt < TRASH_RETENTION_MS);
}

function normalizeTrash(raw: unknown): TrashItem[] {
  if (!Array.isArray(raw)) return [];
  const validKinds = new Set(["todo", "memo", "plan", "countdown", "schedule"]);
  const now = Date.now();
  const list: TrashItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.id !== "string" ||
      !obj.id ||
      typeof obj.kind !== "string" ||
      !validKinds.has(obj.kind) ||
      typeof obj.title !== "string" ||
      typeof obj.deletedAt !== "number" ||
      !obj.payload ||
      typeof obj.payload !== "object"
    ) {
      continue;
    }
    list.push({
      id: obj.id,
      kind: obj.kind as TrashKind,
      title: obj.title,
      deletedAt: obj.deletedAt,
      payload: obj.payload as
        | TodoItem
        | MemoNote
        | PlanItem
        | CountdownItem
        | ScheduleItem,
    });
  }
  return pruneExpiredTrash(list, now);
}

const VALID_PRIORITIES: ReadonlySet<string> = new Set([
  "urgent",
  "important",
  "normal",
]);
const VALID_REPEATS: ReadonlySet<string> = new Set([
  "none",
  "daily",
  "weekdays",
  "weekly",
  "monthly",
]);

function normalizeTodoItem(item: Record<string, unknown>): TodoItem {
  const base: TodoItem = {
    id: typeof item.id === "string" && item.id ? item.id : makeId("todo"),
    text:
      typeof item.text === "string" && item.text.trim()
        ? item.text.trim()
        : "待办事项",
    done: Boolean(item.done),
    category: item.category === "longterm" ? "longterm" : "today",
    createdAt: typeof item.createdAt === "number" ? item.createdAt : Date.now(),
  };

  if (item.successorCreated === true) base.successorCreated = true;
  if (typeof item.repeatMonthDay === "number" && Number.isInteger(item.repeatMonthDay)
    && item.repeatMonthDay >= 1 && item.repeatMonthDay <= 31) {
    base.repeatMonthDay = item.repeatMonthDay;
  }
  if (typeof item.priority === "string" && VALID_PRIORITIES.has(item.priority)) {
    base.priority = item.priority as TodoPriority;
  }
  if (typeof item.dueDate === "string" && isDateKey(item.dueDate)) {
    base.dueDate = item.dueDate;
  }
  if (typeof item.dueTime === "string" && isValidTimeHHMM(item.dueTime)) {
    base.dueTime = item.dueTime;
  }
  if (typeof item.remindAt === "string" && isValidTimeHHMM(item.remindAt)) {
    base.remindAt = item.remindAt;
  }
  if (typeof item.reminderEnabled === "boolean") {
    base.reminderEnabled = item.reminderEnabled;
  }
  if (typeof item.lastRemindedKey === "string" && item.lastRemindedKey.trim()) {
    base.lastRemindedKey = item.lastRemindedKey;
  }
  if (typeof item.repeat === "string" && VALID_REPEATS.has(item.repeat)) {
    base.repeat = item.repeat as TodoRepeatRule;
  }
  if (
    typeof item.repeatWeekday === "number" &&
    Number.isInteger(item.repeatWeekday) &&
    item.repeatWeekday >= 0 &&
    item.repeatWeekday <= 6
  ) {
    base.repeatWeekday = item.repeatWeekday;
  }
  if (typeof item.tag === "string" && item.tag.trim()) {
    base.tag = item.tag.trim().slice(0, 12);
  }
  if (Array.isArray(item.subtasks)) {
    const subtasks: TodoSubtask[] = item.subtasks
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object"))
      .map((s) => ({
        id: typeof s.id === "string" && s.id ? s.id : makeId("sub"),
        text: typeof s.text === "string" && s.text.trim() ? s.text.trim() : "子任务",
        done: Boolean(s.done),
      }));
    if (subtasks.length > 0) base.subtasks = subtasks;
  }
  if (typeof item.completedAt === "number" && Number.isFinite(item.completedAt)) {
    base.completedAt = item.completedAt;
  }
  if (typeof item.sortOrder === "number" && Number.isFinite(item.sortOrder)) {
    base.sortOrder = item.sortOrder;
  }

  return base;
}

function normalizeTodoSettings(raw: unknown): TodoSettings {
  if (!raw || typeof raw !== "object") {
    return { customTags: [...DEFAULT_TODO_TAGS], autoPostpone: false };
  }
  const obj = raw as Record<string, unknown>;
  const tags: string[] = [];
  if (Array.isArray(obj.customTags)) {
    const seen = new Set<string>();
    for (const entry of obj.customTags) {
      if (typeof entry !== "string") continue;
      const trimmed = entry.trim().slice(0, 12);
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        tags.push(trimmed);
      }
      if (tags.length >= 16) break;
    }
  }
  return {
    customTags: tags.length > 0 ? tags : [...DEFAULT_TODO_TAGS],
    autoPostpone:
      typeof obj.autoPostpone === "boolean" ? obj.autoPostpone : false,
  };
}

function normalizeScheduleItems(raw: unknown): ScheduleItem[] {
  if (!Array.isArray(raw)) return [];
  const list: ScheduleItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    if (
      !isDateKey(obj.date) ||
      typeof obj.startTime !== "string" ||
      !isValidTimeHHMM(obj.startTime)
    ) {
      continue;
    }
    const title =
      typeof obj.title === "string" && obj.title.trim()
        ? obj.title.trim().slice(0, 60)
        : "";
    if (!title) continue;
    list.push({
      id: typeof obj.id === "string" && obj.id ? obj.id : makeId("sch"),
      date: obj.date,
      startTime: obj.startTime,
      endTime:
        typeof obj.endTime === "string" && isValidTimeHHMM(obj.endTime)
          ? obj.endTime
          : null,
      title,
      color:
        typeof obj.color === "string" && VALID_PLAN_COLORS.has(obj.color)
          ? (obj.color as PlanDotColor)
          : "pink",
      done: Boolean(obj.done),
    });
  }
  return list;
}

function normalizeBackupConfig(raw: unknown): BackupConfig {
  if (!raw || typeof raw !== "object") return { customDir: null };
  const obj = raw as Record<string, unknown>;
  return {
    customDir:
      typeof obj.customDir === "string" && obj.customDir.trim().length > 0
        ? obj.customDir.trim()
        : null,
  };
}

function normalizeShortcuts(raw: unknown): ShortcutSettings {
  const defaults = DEFAULT_SHORTCUT_SETTINGS;
  if (!raw || typeof raw !== "object") {
    return { enabled: defaults.enabled, bindings: { ...defaults.bindings } };
  }
  const obj = raw as Record<string, unknown>;
  const rawBindings =
    obj.bindings && typeof obj.bindings === "object"
      ? (obj.bindings as Record<string, unknown>)
      : {};
  const bindings = { ...defaults.bindings };
  for (const key of Object.keys(defaults.bindings) as ShortcutActionId[]) {
    if (typeof rawBindings[key] === "string") {
      bindings[key] = rawBindings[key].trim();
    }
  }
  return {
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : defaults.enabled,
    bindings,
  };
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
        .map(normalizeTodoItem)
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
    typography: normalizeTypography(obj.typography),
    updater: normalizeUpdater(obj.updater),
    onboardingCompleted:
      typeof obj.onboardingCompleted === "boolean"
        ? obj.onboardingCompleted
        : true,
    trash: normalizeTrash(obj.trash),
    careReminders: normalizeCare(obj.careReminders),
    backupConfig: normalizeBackupConfig(obj.backupConfig),
    shortcuts: normalizeShortcuts(obj.shortcuts),
    todoSettings: normalizeTodoSettings(obj.todoSettings),
    scheduleItems: normalizeScheduleItems(obj.scheduleItems),
  };
}

interface HistorySnapshot {
  label: string;
  calendarCheckIns: Record<string, CalendarCheckIn>;
  plans: PlanItem[];
  todos: TodoItem[];
  memos: MemoNote[];
  activeMemoId: string;
  layouts: Record<WidgetId, WidgetLayout> | null;
  countdowns: CountdownItem[];
  scheduleItems: ScheduleItem[];
  trash: TrashItem[];
}

function captureSnapshot(state: JournalStore, label: string): HistorySnapshot {
  return {
    label,
    calendarCheckIns: state.calendarCheckIns,
    plans: state.plans,
    todos: state.todos,
    memos: state.memos,
    activeMemoId: state.activeMemoId,
    layouts: state.layouts,
    countdowns: state.countdowns,
    scheduleItems: state.scheduleItems,
    trash: state.trash,
  };
}

let undoStack: HistorySnapshot[] = [];
let redoStack: HistorySnapshot[] = [];
let lastCoalesceKey: string | null = null;
let lastCoalesceAt = 0;

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let hasPendingWrite = false;
let hydration: Promise<void> | null = null;
let needsAnotherPersist = false;
let activePersistPromise: Promise<void> | null = null;
let activeRestore: Promise<void> | null = null;
const draftFlushers = new Set<() => void>();

export function registerDraftFlusher(flusher: () => void): () => void {
  draftFlushers.add(flusher);
  return () => {
    draftFlushers.delete(flusher);
  };
}

function flushPendingDrafts(): void {
  for (const flusher of Array.from(draftFlushers)) {
    flusher();
  }
}

interface JournalStore extends JournalStoreData {
  hydrated: boolean;
  saveStatus: SaveStatus;
  backupWarning: string | null;
  updateCare: (patch: Partial<CareSettings>) => void;
  lastSavedAt: number | null;
  saveError: string | null;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;

  hydrate: () => Promise<void>;
  flushSave: () => Promise<void>;
  exportCurrentData: () => JournalStoreData;
  applyImportedBackup: (raw: unknown) => Promise<void>;
  undo: () => void;
  redo: () => void;

  restoreFromTrash: (trashId: string) => boolean;
  deleteTrashItem: (trashId: string) => void;
  emptyTrash: () => void;

  updateBackupConfig: (patch: Partial<BackupConfig>) => void;
  updateShortcuts: (patch: Partial<ShortcutSettings>) => void;
  setShortcutBinding: (action: ShortcutActionId, shortcut: string) => void;
  resetShortcuts: () => void;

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

  addTodo: (text: string, category: TodoTab, extras?: TodoInputExtras) => void;
  updateTodo: (
    id: string,
    patch: Partial<
      Pick<
        TodoItem,
        | "text"
        | "category"
        | "priority"
        | "dueDate"
        | "dueTime"
        | "remindAt"
        | "reminderEnabled"
        | "repeat"
        | "repeatWeekday"
        | "tag"
      >
    >,
  ) => void;
  toggleTodo: (id: string) => void;
  deleteTodo: (id: string) => void;
  addSubtask: (todoId: string, text: string) => void;
  toggleSubtask: (todoId: string, subtaskId: string) => void;
  deleteSubtask: (todoId: string, subtaskId: string) => void;
  reorderTodos: (dragId: string, targetId: string, orderedIds: string[]) => void;
  moveTodoToDay: (id: string, date: string) => void;
  postponeOverdueTodos: (todayKey: string, silent?: boolean) => number;
  markTodosReminded: (keys: ReadonlyMap<string, string>) => void;
  updateTodoSettings: (patch: Partial<TodoSettings>) => void;
  addCustomTag: (tag: string) => void;
  removeCustomTag: (tag: string) => void;

  addScheduleItem: (
    item: Omit<ScheduleItem, "id" | "done">,
  ) => void;
  toggleScheduleItem: (id: string) => void;
  deleteScheduleItem: (id: string) => void;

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
  toggleTimer: () => void;
  finishTimer: () => "focus" | "break" | undefined;

  addCountdown: (title: string, targetDate: string, color: PlanDotColor) => void;
  deleteCountdown: (id: string) => void;

  updateGlobalTypography: (
    patch: Partial<TypographySettings["global"]> & {
      textShadow?: TextShadowMode;
    },
  ) => void;
  updateModuleTypography: (
    target: TypographyTargetId,
    patch: Partial<ModuleFontColors>,
  ) => void;
  resetModuleTypography: (target: TypographyTargetId) => void;
  updateCalendarHighlights: (patch: Partial<CalendarHighlightColors>) => void;
  resetCalendarHighlights: () => void;
  applyTypographyPreset: (
    presetId: string,
    clearModuleOverrides?: boolean,
  ) => void;
  resetAllTypography: () => void;

  updateUpdaterSettings: (patch: Partial<UpdaterSettings>) => void;
  setOnboardingCompleted: (completed: boolean) => void;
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
    typography: state.typography,
    updater: state.updater,
    onboardingCompleted: state.onboardingCompleted,
    trash: state.trash,
    careReminders: state.careReminders,
    backupConfig: state.backupConfig,
    shortcuts: state.shortcuts,
    todoSettings: state.todoSettings,
    scheduleItems: state.scheduleItems,
  };
}

const initialDefaults = createDefaultData();

export const useJournalStore = create<JournalStore>((set, get) => {
  const persistNow = async (): Promise<void> => {
    if (!get().hydrated) return;
    if (activePersistPromise) {
      needsAnotherPersist = true;
      await activePersistPromise;
      return;
    }

    const run = (async () => {
      try {
        do {
          needsAnotherPersist = false;
          hasPendingWrite = false;
          const current = get();
          if (current.saveStatus !== "saving" || current.saveError !== null) {
            set({ saveStatus: "saving", saveError: null });
          }
          try {
            const backup = await saveStoreData(pickData(get()));
            set({
              ...(backup && { backupWarning: backup.warning }),
              saveStatus: hasPendingWrite ? "saving" : "saved",
              lastSavedAt: Date.now(),
              saveError: null,
            });
          } catch (error) {
            hasPendingWrite = true;
            set({
              saveStatus: "error",
              saveError: `保存失败：${String(error)}`,
            });
          }
        } while (needsAnotherPersist && get().hydrated);
      } finally {
        activePersistPromise = null;
      }
    })();

    activePersistPromise = run;
    await run;
  };

  const scheduleSave = () => {
    if (!get().hydrated) return;
    hasPendingWrite = true;
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
    }
    const current = get();
    if (current.saveStatus !== "saving" || current.saveError !== null) {
      set({ saveStatus: "saving", saveError: null });
    }
    saveTimer = setTimeout(() => {
      saveTimer = null;
      void persistNow();
    }, SAVE_DEBOUNCE_MS);
  };

  const drainWrites = async () => {
    // A new edit can arrive while the preceding IPC write is still in flight.
    do {
      if (saveTimer !== null) {
        clearTimeout(saveTimer);
        saveTimer = null;
      }
      if (hasPendingWrite) await persistNow();
      else await activePersistPromise;
    } while (get().hydrated && get().saveStatus !== "error" && hasPendingWrite);
  };

  const pushUndo = (label: string, coalesceKey?: string) => {
    if (!get().hydrated) return;
    const now = Date.now();
    if (
      coalesceKey &&
      lastCoalesceKey === coalesceKey &&
      now - lastCoalesceAt < COALESCE_WINDOW_MS &&
      undoStack.length > 0
    ) {
      lastCoalesceAt = now;
      return;
    }
    lastCoalesceKey = coalesceKey ?? null;
    lastCoalesceAt = now;
    undoStack.push(captureSnapshot(get(), label));
    if (undoStack.length > MAX_UNDO_STEPS) {
      undoStack.shift();
    }
    redoStack = [];
    set({
      canUndo: undoStack.length > 0,
      canRedo: false,
      undoLabel: undoStack.at(-1)?.label ?? null,
      redoLabel: null,
    });
  };

  const resetHistory = () => {
    undoStack = [];
    redoStack = [];
    lastCoalesceKey = null;
    lastCoalesceAt = 0;
  };

  return {
    ...initialDefaults,
    hydrated: false,
    saveStatus: "idle",
    backupWarning: null,
    lastSavedAt: null,
    saveError: null,
    canUndo: false,
    canRedo: false,
    undoLabel: null,
    redoLabel: null,

    hydrate: () => {
      if (get().hydrated) return Promise.resolve();
      // React StrictMode can mount twice before the first IPC request finishes.
      hydration ??= loadStoreData<unknown>()
        .then((loaded) => {
          resetHistory();
          set({
            ...(loaded === null ? createDefaultData() : normalizeLoadedData(loaded)),
            hydrated: true,
            saveStatus: loaded === null ? "idle" : "saved",
            saveError: null,
            canUndo: false,
            canRedo: false,
            undoLabel: null,
            redoLabel: null,
          });
          if (loaded === null) scheduleSave();
        })
        .catch((error) => {
          set({
            hydrated: false,
            saveStatus: "error",
            saveError: `读取本地数据失败：${String(error)}`,
          });
        })
        .finally(() => {
          hydration = null;
        });
      return hydration;
    },

    flushSave: async () => {
      flushPendingDrafts();
      // A failed restore leaves the current journal intact. Its caller shows
      // the import error, while quit still needs to flush the current journal.
      if (activeRestore) await activeRestore.catch(() => undefined);
      await drainWrites();
    },

    exportCurrentData: () => {
      flushPendingDrafts();
      return pickData(get());
    },

    applyImportedBackup: async (raw) => {
      if (activeRestore) throw new Error("正在恢复另一份备份");
      flushPendingDrafts();
      const normalized = normalizeLoadedData(raw);
      activeRestore = (async () => {
        await drainWrites();
        if (!get().hydrated || get().saveStatus === "error") {
          throw new Error("当前手账尚未保存，已取消恢复");
        }
        // The backup cannot choose local write destinations, OS hotkeys, or update mirrors.
        normalized.backupConfig = get().backupConfig;
        normalized.shortcuts = get().shortcuts;
        normalized.careReminders = get().careReminders;
        normalized.updater = get().updater;
        delete normalized.pomodoro.timer;
        await restoreStoreBackup(normalized);
        resetHistory();
        set({
          ...normalized,
          saveStatus: "saved",
          lastSavedAt: Date.now(),
          saveError: null,
          canUndo: false,
          canRedo: false,
          undoLabel: null,
          redoLabel: null,
        });
      })();
      try {
        await activeRestore;
      } finally {
        activeRestore = null;
      }
    },

    undo: () => {
      flushPendingDrafts();
      const prev = undoStack.pop();
      if (!prev) return;
      lastCoalesceKey = null;
      redoStack.push(captureSnapshot(get(), prev.label));
      set({
        calendarCheckIns: prev.calendarCheckIns,
        plans: prev.plans,
        todos: prev.todos,
        memos: prev.memos,
        activeMemoId: prev.activeMemoId,
        layouts: prev.layouts,
        countdowns: prev.countdowns,
        scheduleItems: prev.scheduleItems,
        trash: prev.trash,
        canUndo: undoStack.length > 0,
        canRedo: redoStack.length > 0,
        undoLabel: undoStack.at(-1)?.label ?? null,
        redoLabel: redoStack.at(-1)?.label ?? null,
      });
      scheduleSave();
    },

    redo: () => {
      const next = redoStack.pop();
      if (!next) return;
      lastCoalesceKey = null;
      undoStack.push(captureSnapshot(get(), next.label));
      set({
        calendarCheckIns: next.calendarCheckIns,
        plans: next.plans,
        todos: next.todos,
        memos: next.memos,
        activeMemoId: next.activeMemoId,
        layouts: next.layouts,
        countdowns: next.countdowns,
        scheduleItems: next.scheduleItems,
        trash: next.trash,
        canUndo: undoStack.length > 0,
        canRedo: redoStack.length > 0,
        undoLabel: undoStack.at(-1)?.label ?? null,
        redoLabel: redoStack.at(-1)?.label ?? null,
      });
      scheduleSave();
    },

    restoreFromTrash: (trashId) => {
      const entry = get().trash.find((item) => item.id === trashId);
      if (!entry) return false;
      pushUndo(`恢复「${entry.title}」`);
      set((state) => {
        const trash = state.trash.filter((item) => item.id !== trashId);
        // Merged backups can contain a live record with the same ID. Keep both.
        const recover = <T extends { id: string }>(items: T[], payload: T): T => {
          return items.some((item) => item.id === payload.id)
            ? { ...payload, id: makeId(entry.kind) }
            : payload;
        };
        if (entry.kind === "todo") {
          const payload = recover(state.todos, entry.payload as TodoItem);
          return { todos: [payload, ...state.todos], trash };
        }
        if (entry.kind === "memo") {
          const payload = recover(state.memos, entry.payload as MemoNote);
          return {
            memos: [...state.memos, payload],
            activeMemoId: payload.id,
            trash,
          };
        }
        if (entry.kind === "plan") {
          const payload = recover(state.plans, entry.payload as PlanItem);
          return { plans: [...state.plans, payload], trash };
        }
        if (entry.kind === "countdown") {
          const payload = recover(state.countdowns, entry.payload as CountdownItem);
          return { countdowns: [...state.countdowns, payload], trash };
        }
        const payload = recover(state.scheduleItems, entry.payload as ScheduleItem);
        return { scheduleItems: [...state.scheduleItems, payload], trash };
      });
      scheduleSave();
      return true;
    },

    deleteTrashItem: (trashId) => {
      if (!get().trash.some((item) => item.id === trashId)) return;
      pushUndo("彻底删除回收站记录");
      set((state) => ({
        trash: state.trash.filter((item) => item.id !== trashId),
      }));
      scheduleSave();
    },

    emptyTrash: () => {
      if (get().trash.length === 0) return;
      pushUndo("清空回收站");
      set({ trash: [] });
      scheduleSave();
    },

    updateCare: (patch) => {
      set({ careReminders: normalizeCare({ ...get().careReminders, ...patch }) });
      scheduleSave();
    },

    updateBackupConfig: (patch) => {
      set((state) => ({
        backupConfig: {
          customDir:
            patch.customDir !== undefined
              ? patch.customDir?.trim() || null
              : state.backupConfig.customDir,
        },
      }));
      scheduleSave();
    },

    updateShortcuts: (patch) => {
      set((state) => ({
        shortcuts: {
          enabled:
            patch.enabled !== undefined
              ? patch.enabled
              : state.shortcuts.enabled,
          bindings:
            patch.bindings !== undefined
              ? { ...state.shortcuts.bindings, ...patch.bindings }
              : state.shortcuts.bindings,
        },
      }));
      scheduleSave();
    },

    setShortcutBinding: (action, shortcut) => {
      set((state) => ({
        shortcuts: {
          ...state.shortcuts,
          bindings: {
            ...state.shortcuts.bindings,
            [action]: shortcut.trim(),
          },
        },
      }));
      scheduleSave();
    },

    resetShortcuts: () => {
      set({
        shortcuts: {
          enabled: DEFAULT_SHORTCUT_SETTINGS.enabled,
          bindings: { ...DEFAULT_SHORTCUT_SETTINGS.bindings },
        },
      });
      scheduleSave();
    },

    upsertCalendarCheckIn: (dateKey, payload) => {
      pushUndo(`修改 ${dateKey} 打卡`);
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
      if (!(dateKey in get().calendarCheckIns)) return;
      pushUndo(`清除 ${dateKey} 打卡`);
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
      pushUndo(`新增计划「${trimmed}」`);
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
      pushUndo("编辑计划");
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
      const target = get().plans.find((item) => item.id === id);
      if (!target || target.stars === nextStars) return;
      pushUndo(`调整「${target.title}」进度`);
      set((state) => ({
        plans: state.plans.map((item) =>
          item.id === id ? { ...item, stars: nextStars } : item,
        ),
      }));
      scheduleSave();
    },

    deletePlan: (id) => {
      const target = get().plans.find((item) => item.id === id);
      if (!target) return;
      pushUndo(`删除计划「${target.title}」`);
      const trashed: TrashItem = {
        id: makeId("trash"),
        kind: "plan",
        title: target.title,
        deletedAt: Date.now(),
        payload: target,
      };
      set((state) => ({
        plans: state.plans.filter((item) => item.id !== id),
        trash: [trashed, ...pruneExpiredTrash(state.trash)],
      }));
      scheduleSave();
    },

    addTodo: (text, category, extras) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      pushUndo(`添加待办「${trimmed}」`);
      const now = Date.now();
      const item: TodoItem = {
        id: makeId("todo"),
        text: trimmed,
        done: false,
        category,
        createdAt: now,
      };
      if (extras?.priority && extras.priority !== "normal") {
        item.priority = extras.priority;
      }
      if (extras?.dueDate && isDateKey(extras.dueDate)) {
        item.dueDate = extras.dueDate;
      }
      if (extras?.dueTime && isValidTimeHHMM(extras.dueTime)) {
        item.dueTime = extras.dueTime;
      }
      if (extras?.remindAt && isValidTimeHHMM(extras.remindAt)) {
        item.remindAt = extras.remindAt;
      }
      if (extras?.reminderEnabled) {
        item.reminderEnabled = true;
      }
      if (extras?.repeat && extras.repeat !== "none") {
        item.repeat = extras.repeat;
        if (extras.repeatMonthDay) item.repeatMonthDay = extras.repeatMonthDay;
        if (typeof extras.repeatWeekday === "number") {
          item.repeatWeekday = extras.repeatWeekday;
        }
      }
      const cleanTag = extras?.tag?.trim().slice(0, 12) || null;
      if (cleanTag) {
        item.tag = cleanTag;
      }
      if (extras?.subtasks && extras.subtasks.length > 0) {
        item.subtasks = extras.subtasks;
      }

      set((state) => {
        const nextTags =
          cleanTag &&
          !state.todoSettings.customTags.includes(cleanTag) &&
          state.todoSettings.customTags.length < 16
            ? [...state.todoSettings.customTags, cleanTag]
            : state.todoSettings.customTags;
        return {
          todos: [item, ...state.todos],
          ...(nextTags !== state.todoSettings.customTags
            ? {
                todoSettings: {
                  ...state.todoSettings,
                  customTags: nextTags,
                },
              }
            : {}),
        };
      });
      scheduleSave();
    },

    updateTodo: (id, patch) => {
      const target = get().todos.find((item) => item.id === id);
      if (!target) return;
      pushUndo(`编辑待办「${target.text}」`);
      const cleanTag =
        patch.tag !== undefined ? patch.tag?.trim().slice(0, 12) || null : undefined;
      set((state) => {
        const todos = state.todos.map((item) => {
          if (item.id !== id) return item;
          const next: TodoItem = {
            ...item,
            text:
              patch.text !== undefined && patch.text.trim()
                ? patch.text.trim()
                : item.text,
            category: patch.category ?? item.category,
            priority:
              patch.priority !== undefined ? patch.priority : item.priority,
            dueDate: patch.dueDate !== undefined ? patch.dueDate : item.dueDate,
            dueTime: patch.dueTime !== undefined ? patch.dueTime : item.dueTime,
            remindAt:
              patch.remindAt !== undefined ? patch.remindAt : item.remindAt,
            reminderEnabled:
              patch.reminderEnabled !== undefined
                ? patch.reminderEnabled
                : item.reminderEnabled,
            repeat: patch.repeat !== undefined ? patch.repeat : item.repeat,
            repeatWeekday:
              patch.repeatWeekday !== undefined
                ? patch.repeatWeekday
                : item.repeatWeekday,
            tag: cleanTag !== undefined ? cleanTag : item.tag,
          };
          if (next.dueDate !== item.dueDate || next.repeat !== item.repeat) {
            next.repeatMonthDay = null;
            if (patch.repeatWeekday === undefined) next.repeatWeekday = null;
          }
          if (next.dueDate !== item.dueDate || next.dueTime !== item.dueTime || next.remindAt !== item.remindAt) {
            next.lastRemindedKey = null;
          }
          return next;
        });
        const nextTags =
          cleanTag &&
          !state.todoSettings.customTags.includes(cleanTag) &&
          state.todoSettings.customTags.length < 16
            ? [...state.todoSettings.customTags, cleanTag]
            : state.todoSettings.customTags;
        return {
          todos,
          ...(nextTags !== state.todoSettings.customTags
            ? { todoSettings: { ...state.todoSettings, customTags: nextTags } }
            : {}),
        };
      });
      scheduleSave();
    },

    toggleTodo: (id) => {
      const target = get().todos.find((item) => item.id === id);
      if (!target) return;
      const becomingDone = !target.done;
      pushUndo(becomingDone ? "完成待办" : "取消完成待办");
      const now = Date.now();
      const todayKey = formatLocalDateKey(new Date(now));

      set((state) => {
        let spawned: TodoItem | null = null;
        if (becomingDone && !target.successorCreated && target.repeat && target.repeat !== "none") {
          // Clamp short months without permanently moving a 31st recurrence to the 28th.
          const monthDay = target.repeat === "monthly"
            ? target.repeatMonthDay ?? Number((target.dueDate ?? todayKey).slice(-2))
            : undefined;
          const nextDate = computeNextRepeatDate(
            target.dueDate,
            target.repeat,
            target.repeatWeekday,
            todayKey,
            monthDay,
          );
          spawned = {
            ...target,
            id: makeId("todo"),
            done: false,
            completedAt: null,
            createdAt: now + 1,
            dueDate: nextDate,
            repeatMonthDay: monthDay,
            successorCreated: false,
            lastRemindedKey: null,
            subtasks: target.subtasks?.map((s) => ({ ...s, done: false })),
          };
        }

        const updated = state.todos.map((item) =>
          item.id === id
            ? {
                ...item,
                done: becomingDone,
                successorCreated: spawned !== null || item.successorCreated,
                completedAt: becomingDone ? now : null,
              }
            : item,
        );
        return {
          todos: spawned ? [spawned, ...updated] : updated,
        };
      });
      scheduleSave();
    },

    deleteTodo: (id) => {
      const target = get().todos.find((item) => item.id === id);
      if (!target) return;
      pushUndo(`删除待办「${target.text}」`);
      const trashed: TrashItem = {
        id: makeId("trash"),
        kind: "todo",
        title: target.text,
        deletedAt: Date.now(),
        payload: target,
      };
      set((state) => ({
        todos: state.todos.filter((item) => item.id !== id),
        trash: [trashed, ...pruneExpiredTrash(state.trash)],
      }));
      scheduleSave();
    },

    addSubtask: (todoId, text) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      const target = get().todos.find((t) => t.id === todoId);
      if (!target) return;
      pushUndo(`新增子任务「${trimmed}」`);
      const sub: TodoSubtask = {
        id: makeId("sub"),
        text: trimmed.slice(0, 60),
        done: false,
      };
      set((state) => ({
        todos: state.todos.map((item) =>
          item.id === todoId
            ? { ...item, subtasks: [...(item.subtasks ?? []), sub] }
            : item,
        ),
      }));
      scheduleSave();
    },

    toggleSubtask: (todoId, subtaskId) => {
      const target = get().todos.find((t) => t.id === todoId);
      if (!target?.subtasks?.some((s) => s.id === subtaskId)) return;
      pushUndo("切换子任务状态");
      set((state) => ({
        todos: state.todos.map((item) =>
          item.id === todoId
            ? {
                ...item,
                subtasks: (item.subtasks ?? []).map((s) =>
                  s.id === subtaskId ? { ...s, done: !s.done } : s,
                ),
              }
            : item,
        ),
      }));
      scheduleSave();
    },

    deleteSubtask: (todoId, subtaskId) => {
      const target = get().todos.find((t) => t.id === todoId);
      if (!target?.subtasks?.some((s) => s.id === subtaskId)) return;
      pushUndo("删除子任务");
      set((state) => ({
        todos: state.todos.map((item) => {
          if (item.id !== todoId) return item;
          const remaining = (item.subtasks ?? []).filter(
            (s) => s.id !== subtaskId,
          );
          return {
            ...item,
            subtasks: remaining.length > 0 ? remaining : undefined,
          };
        }),
      }));
      scheduleSave();
    },

    reorderTodos: (dragId, targetId, orderedIds) => {
      if (dragId === targetId) return;
      const fromIdx = orderedIds.indexOf(dragId);
      const toIdx = orderedIds.indexOf(targetId);
      if (fromIdx < 0 || toIdx < 0) return;
      const nextOrder = [...orderedIds];
      const [moved] = nextOrder.splice(fromIdx, 1);
      nextOrder.splice(toIdx, 0, moved);
      const orderMap = new Map(nextOrder.map((id, idx) => [id, idx]));
      pushUndo("调整待办顺序");
      set((state) => ({
        todos: state.todos.map((item) => {
          const idx = orderMap.get(item.id);
          return idx !== undefined ? { ...item, sortOrder: idx } : item;
        }),
      }));
      scheduleSave();
    },

    moveTodoToDay: (id, date) => {
      const target = get().todos.find((item) => item.id === id);
      if (!target || target.done || target.dueDate === date || !parseDateKey(date)) return;
      pushUndo("调整待办日期");
      set((state) => ({
        todos: state.todos.map((item) => item.id === id ? moveOccurrence(item, date) : item),
      }));
      scheduleSave();
    },

    postponeOverdueTodos: (todayKey, silent = false) => {
      const overdueCount = get().todos.filter(
        (item) => !item.done && item.dueDate && item.dueDate < todayKey,
      ).length;
      if (overdueCount === 0) return 0;
      if (!silent) {
        pushUndo(`顺延 ${overdueCount} 项逾期事项到今天`);
      }
      set((state) => ({
        todos: state.todos.map((item) =>
          !item.done && item.dueDate && item.dueDate < todayKey
            ? moveOccurrence(item, todayKey)
            : item,
        ),
      }));
      scheduleSave();
      return overdueCount;
    },

    markTodosReminded: (keys) => {
      if (!keys.size) return;
      set((state) => ({
        todos: state.todos.map((item) => {
          const key = keys.get(item.id);
          return key ? { ...item, lastRemindedKey: key } : item;
        }),
      }));
      scheduleSave();
    },

    updateTodoSettings: (patch) => {
      set((state) => ({
        todoSettings: {
          ...state.todoSettings,
          ...patch,
        },
      }));
      scheduleSave();
    },

    addCustomTag: (tag) => {
      const trimmed = tag.trim().slice(0, 12);
      if (!trimmed) return;
      const cur = get().todoSettings.customTags;
      if (cur.includes(trimmed) || cur.length >= 16) return;
      set((state) => ({
        todoSettings: {
          ...state.todoSettings,
          customTags: [...state.todoSettings.customTags, trimmed],
        },
      }));
      scheduleSave();
    },

    removeCustomTag: (tag) => {
      const cur = get().todoSettings.customTags;
      if (!cur.includes(tag)) return;
      set((state) => ({
        todoSettings: {
          ...state.todoSettings,
          customTags: state.todoSettings.customTags.filter((t) => t !== tag),
        },
      }));
      scheduleSave();
    },

    addScheduleItem: (payload) => {
      const title = payload.title.trim().slice(0, 60);
      if (!title || !isDateKey(payload.date) || !isValidTimeHHMM(payload.startTime)) {
        return;
      }
      pushUndo(`添加日程「${title}」`);
      const next: ScheduleItem = {
        id: makeId("sch"),
        date: payload.date,
        startTime: payload.startTime,
        endTime:
          payload.endTime && isValidTimeHHMM(payload.endTime)
            ? payload.endTime
            : null,
        title,
        color: payload.color,
        done: false,
      };
      set((state) => ({
        scheduleItems: [...state.scheduleItems, next].sort((a, b) =>
          a.startTime.localeCompare(b.startTime),
        ),
      }));
      scheduleSave();
    },

    toggleScheduleItem: (id) => {
      const target = get().scheduleItems.find((s) => s.id === id);
      if (!target) return;
      pushUndo(target.done ? "取消完成日程" : "完成日程");
      set((state) => ({
        scheduleItems: state.scheduleItems.map((item) =>
          item.id === id ? { ...item, done: !item.done } : item,
        ),
      }));
      scheduleSave();
    },

    deleteScheduleItem: (id) => {
      const target = get().scheduleItems.find((s) => s.id === id);
      if (!target) return;
      pushUndo(`删除日程「${target.title}」`);
      const trashed: TrashItem = {
        id: makeId("trash"),
        kind: "schedule",
        title: `${target.startTime} ${target.title}`,
        deletedAt: Date.now(),
        payload: target,
      };
      set((state) => ({
        scheduleItems: state.scheduleItems.filter((item) => item.id !== id),
        trash: [trashed, ...pruneExpiredTrash(state.trash)],
      }));
      scheduleSave();
    },

    addMemo: (theme = "cream") => {
      const id = makeId("memo");
      pushUndo("新建便签");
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
      pushUndo("编辑便签", `memo:${id}`);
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
      const state = get();
      if (state.memos.length <= 1) return;
      const target = state.memos.find((memo) => memo.id === id);
      if (!target) return;
      pushUndo(`删除便签「${target.title || "无标题"}」`);
      const trashed: TrashItem = {
        id: makeId("trash"),
        kind: "memo",
        title: target.title.trim() || "无标题便签",
        deletedAt: Date.now(),
        payload: target,
      };
      set((prev) => {
        if (prev.memos.length <= 1) return prev;
        const remaining = prev.memos.filter((memo) => memo.id !== id);
        const activeMemoId =
          prev.activeMemoId === id ? remaining[0].id : prev.activeMemoId;
        return {
          memos: remaining,
          activeMemoId,
          trash: [trashed, ...pruneExpiredTrash(prev.trash)],
        };
      });
      scheduleSave();
    },

    setActiveMemoId: (id) => {
      const state = get();
      if (state.activeMemoId === id || !state.memos.some((m) => m.id === id)) {
        return;
      }
      set({ activeMemoId: id });
      scheduleSave();
    },

    ensureLayouts: (viewportW, viewportH) => {
      if (get().layouts !== null) return;
      set({ layouts: computeDefaultLayouts(viewportW, viewportH) });
    },

    updateWidgetLayout: (id, patch) => {
      let changed = false;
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
        if (
          state.layouts !== null &&
          next.x === current.x &&
          next.y === current.y &&
          next.w === current.w &&
          next.h === current.h &&
          next.opacity === current.opacity &&
          next.visible === current.visible
        ) {
          return state;
        }
        changed = true;
        return { layouts: { ...base, [id]: next } };
      });
      if (changed) {
        pushUndo(`调整 ${WIDGET_LABELS[id]} 布局`, `layout:${id}`);
        scheduleSave();
      }
    },

    resetLayouts: (viewportW, viewportH) => {
      pushUndo("重置默认布局");
      set({ layouts: computeDefaultLayouts(viewportW, viewportH) });
      scheduleSave();
    },

    updateWallpaper: (patch) => {
      let changed = false;
      set((state) => {
        const next: WallpaperSettings = {
          ...state.wallpaper,
          ...patch,
          // An explicit manual selection wins until automation is enabled again.
          plan: patch.plan ?? (patch.mode && state.wallpaper.plan.mode !== "off"
            ? { ...state.wallpaper.plan, mode: "off" } : state.wallpaper.plan),
          dimOverlay:
            patch.dimOverlay !== undefined
              ? clampDimOverlay(patch.dimOverlay)
              : state.wallpaper.dimOverlay,
        };
        if (isSameWallpaper(state.wallpaper, next)) {
          return state;
        }
        changed = true;
        return { wallpaper: next };
      });
      if (changed) {
        scheduleSave();
      }
    },

    updateQuote: (patch) => {
      let changed = false;
      set((state) => {
        const next: QuoteSettings = {
          ...state.quote,
          ...patch,
          customText:
            patch.customText !== undefined
              ? patch.customText?.trim() || null
              : state.quote.customText,
          opacity:
            patch.opacity !== undefined
              ? clampOpacity(patch.opacity)
              : state.quote.opacity,
        };
        if (
          next.customText === state.quote.customText &&
          next.hidden === state.quote.hidden &&
          next.opacity === state.quote.opacity
        ) {
          return state;
        }
        changed = true;
        return { quote: next };
      });
      if (changed) {
        scheduleSave();
      }
    },

    updatePomodoro: (patch) => {
      set({ pomodoro: { ...get().pomodoro, ...patch } });
      scheduleSave();
    },

    toggleTimer: () => {
      const { pomodoro, updatePomodoro } = get();
      const timer = pomodoro.timer ?? {
        phase: "focus", endsAt: null, remainingMs: pomodoro.focusMinutes * 60000,
      };
      const now = Date.now();
      if (timer.endsAt !== null && timer.endsAt <= now) return;
      updatePomodoro({ timer: timer.endsAt === null
        ? { ...timer, endsAt: now + timer.remainingMs }
        : { ...timer, endsAt: null, remainingMs: Math.min(timer.remainingMs, timer.endsAt - now) },
      });
    },

    finishTimer: () => {
      const { pomodoro, updatePomodoro } = get();
      const timer = pomodoro.timer;
      if (!timer?.endsAt || timer.endsAt > Date.now()) return;
      const focus = timer.phase === "focus";
      const patch: Partial<PomodoroSettings> = {
        timer: {
          phase: focus ? "break" : "focus",
          endsAt: null,
          remainingMs: (focus ? pomodoro.breakMinutes : pomodoro.focusMinutes) * 60000,
        },
      };
      if (focus) {
        const date = formatLocalDateKey(new Date(timer.endsAt));
        const daily = { ...pomodoro.dailyMinutes };
        daily[date] = (daily[date] ?? 0) + pomodoro.focusMinutes;
        if (Object.keys(daily).length > 365) delete daily[Object.keys(daily).sort()[0]];
        patch.dailyMinutes = daily;
        patch.completedSessions = pomodoro.completedSessions + 1;
      }
      updatePomodoro(patch);
      return timer.phase;
    },

    addCountdown: (title, targetDate, color) => {
      const trimmed = title.trim();
      if (!trimmed || !isDateKey(targetDate)) return;
      pushUndo(`添加倒数日「${trimmed}」`);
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
      const target = get().countdowns.find((item) => item.id === id);
      if (!target) return;
      pushUndo(`删除倒数日「${target.title}」`);
      const trashed: TrashItem = {
        id: makeId("trash"),
        kind: "countdown",
        title: target.title,
        deletedAt: Date.now(),
        payload: target,
      };
      set((state) => ({
        countdowns: state.countdowns.filter((item) => item.id !== id),
        trash: [trashed, ...pruneExpiredTrash(state.trash)],
      }));
      scheduleSave();
    },

    updateGlobalTypography: (patch) => {
      let changed = false;
      set((state) => {
        const next: TypographySettings = {
          ...state.typography,
          global: {
            primary:
              patch.primary !== undefined
                ? normalizeHexColor(patch.primary, state.typography.global.primary)
                : state.typography.global.primary,
            secondary:
              patch.secondary !== undefined
                ? normalizeHexColor(
                    patch.secondary,
                    state.typography.global.secondary,
                  )
                : state.typography.global.secondary,
            accent:
              patch.accent !== undefined
                ? normalizeHexColor(patch.accent, state.typography.global.accent)
                : state.typography.global.accent,
          },
          textShadow: patch.textShadow ?? state.typography.textShadow,
        };
        if (isSameTypography(state.typography, next)) return state;
        changed = true;
        return { typography: next };
      });
      if (changed) {
        scheduleSave();
      }
    },

    updateModuleTypography: (target, patch) => {
      let changed = false;
      set((state) => {
        const current = state.typography.modules[target] ?? {};
        const resolveField = (
          key: keyof ModuleFontColors,
        ): string | undefined => {
          if (!(key in patch)) return current[key];
          const val = patch[key];
          if (val === undefined || val === "") return undefined;
          return normalizeOptionalHexColor(val) ?? current[key];
        };

        const primary = resolveField("primary");
        const secondary = resolveField("secondary");
        const accent = resolveField("accent");

        const nextModules = { ...state.typography.modules };
        if (primary || secondary || accent) {
          const entry: ModuleFontColors = {};
          if (primary) entry.primary = primary;
          if (secondary) entry.secondary = secondary;
          if (accent) entry.accent = accent;
          nextModules[target] = entry;
        } else {
          delete nextModules[target];
        }

        const next: TypographySettings = {
          ...state.typography,
          modules: nextModules,
        };
        if (isSameTypography(state.typography, next)) return state;
        changed = true;
        return { typography: next };
      });
      if (changed) {
        scheduleSave();
      }
    },

    resetModuleTypography: (target) => {
      let changed = false;
      set((state) => {
        if (!(target in state.typography.modules)) return state;
        const nextModules = { ...state.typography.modules };
        delete nextModules[target];
        changed = true;
        return { typography: { ...state.typography, modules: nextModules } };
      });
      if (changed) {
        scheduleSave();
      }
    },

    updateCalendarHighlights: (patch) => {
      let changed = false;
      set((state) => {
        const cur = state.typography.calendar;
        const next: TypographySettings = {
          ...state.typography,
          calendar: {
            holiday:
              patch.holiday !== undefined
                ? normalizeHexColor(patch.holiday, cur.holiday)
                : cur.holiday,
            weekend:
              patch.weekend !== undefined
                ? normalizeHexColor(patch.weekend, cur.weekend)
                : cur.weekend,
            solarTerm:
              patch.solarTerm !== undefined
                ? normalizeHexColor(patch.solarTerm, cur.solarTerm)
                : cur.solarTerm,
            todayText:
              patch.todayText !== undefined
                ? normalizeHexColor(patch.todayText, cur.todayText)
                : cur.todayText,
            todayRing:
              patch.todayRing !== undefined
                ? normalizeHexColor(patch.todayRing, cur.todayRing)
                : cur.todayRing,
            workdayTag:
              patch.workdayTag !== undefined
                ? normalizeHexColor(patch.workdayTag, cur.workdayTag)
                : cur.workdayTag,
          },
        };
        if (isSameTypography(state.typography, next)) return state;
        changed = true;
        return { typography: next };
      });
      if (changed) {
        scheduleSave();
      }
    },

    resetCalendarHighlights: () => {
      let changed = false;
      set((state) => {
        const next: TypographySettings = {
          ...state.typography,
          calendar: { ...DEFAULT_TYPOGRAPHY_SETTINGS.calendar },
        };
        if (isSameTypography(state.typography, next)) return state;
        changed = true;
        return { typography: next };
      });
      if (changed) {
        scheduleSave();
      }
    },

    applyTypographyPreset: (presetId, clearModuleOverrides = false) => {
      const preset = TYPOGRAPHY_PRESETS.find((item) => item.id === presetId);
      if (!preset) return;
      let changed = false;
      set((state) => {
        const next: TypographySettings = {
          global: { ...preset.global },
          textShadow: preset.textShadow,
          modules: clearModuleOverrides ? {} : state.typography.modules,
          calendar: { ...preset.calendar },
        };
        if (isSameTypography(state.typography, next)) return state;
        changed = true;
        return { typography: next };
      });
      if (changed) {
        scheduleSave();
      }
    },

    resetAllTypography: () => {
      let changed = false;
      set((state) => {
        const next = createDefaultTypographySettings();
        if (isSameTypography(state.typography, next)) return state;
        changed = true;
        return { typography: next };
      });
      if (changed) {
        scheduleSave();
      }
    },

    updateUpdaterSettings: (patch) => {
      let changed = false;
      set((state) => {
        const next = normalizeUpdater({ ...state.updater, ...patch });
        if (
          next.autoCheck === state.updater.autoCheck &&
          next.skippedVersion === state.updater.skippedVersion &&
          next.mirrorPrefix === state.updater.mirrorPrefix
        ) {
          return state;
        }
        changed = true;
        return { updater: next };
      });
      if (changed) {
        scheduleSave();
      }
    },

    setOnboardingCompleted: (completed) => {
      if (get().onboardingCompleted === completed) return;
      set({ onboardingCompleted: completed });
      scheduleSave();
    },
  };
});
