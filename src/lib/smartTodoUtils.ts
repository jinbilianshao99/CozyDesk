import type {
  TodoItem,
  TodoPriority,
  TodoRepeatRule,
} from "../stores/journalStore";
import { addDaysToDate, formatLocalDateKey } from "./smartTodoParser";

export const PRIORITY_META: Record<
  TodoPriority,
  { label: string; badgeClass: string; dotClass: string; rank: number }
> = {
  urgent: {
    label: "紧急",
    badgeClass: "bg-cozy-coral/15 border-cozy-coral/45 text-cozy-coral",
    dotClass: "bg-cozy-coral",
    rank: 0,
  },
  important: {
    label: "重要",
    badgeClass: "bg-cozy-star/30 border-cozy-star-stroke/55 text-cozy-cocoa",
    dotClass: "bg-cozy-star-stroke",
    rank: 1,
  },
  normal: {
    label: "普通",
    badgeClass: "bg-cozy-beige/70 border-cozy-border text-cozy-latte",
    dotClass: "bg-cozy-border",
    rank: 2,
  },
};

export const REPEAT_LABELS: Record<TodoRepeatRule, string> = {
  none: "不重复",
  daily: "每天",
  weekdays: "工作日",
  weekly: "每周",
  monthly: "每月",
};

const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"];

export function formatRepeatBadge(
  repeat?: TodoRepeatRule,
  repeatWeekday?: number | null,
): string | null {
  if (!repeat || repeat === "none") return null;
  if (
    repeat === "weekly" &&
    typeof repeatWeekday === "number" &&
    repeatWeekday >= 0 &&
    repeatWeekday <= 6
  ) {
    return `每周${WEEKDAY_NAMES[repeatWeekday]}`;
  }
  return REPEAT_LABELS[repeat];
}

export function parseDateKey(dateKey: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function isValidTimeHHMM(value: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(value);
  if (!m) return false;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h >= 0 && h <= 23 && min >= 0 && min <= 59;
}

export function isTodoOverdue(item: TodoItem, todayKey: string): boolean {
  return !item.done && Boolean(item.dueDate && item.dueDate < todayKey);
}

export function formatDueBadge(
  dueDate: string | null | undefined,
  dueTime: string | null | undefined,
  todayKey: string,
): { label: string; overdue: boolean } | null {
  if (!dueDate && !dueTime) return null;
  const overdue = Boolean(dueDate && dueDate < todayKey);
  let dateLabel = "";
  if (dueDate) {
    if (dueDate === todayKey) {
      dateLabel = "今天";
    } else {
      const todayDate = parseDateKey(todayKey);
      const targetDate = parseDateKey(dueDate);
      if (todayDate && targetDate) {
        const diffDays = Math.round(
          (targetDate.getTime() - todayDate.getTime()) / 86_400_000,
        );
        if (diffDays === 1) dateLabel = "明天";
        else if (diffDays === -1) dateLabel = "昨天";
        else if (diffDays === 2) dateLabel = "后天";
        else dateLabel = `${targetDate.getMonth() + 1}/${targetDate.getDate()}`;
      } else {
        dateLabel = dueDate.slice(5);
      }
    }
  }
  const parts = [dateLabel, dueTime ?? ""].filter(Boolean);
  return { label: parts.join(" "), overdue };
}

/**
 * Computes the next scheduled YYYY-MM-DD when a repeating task is completed.
 */
export function computeNextRepeatDate(
  currentDueDate: string | null | undefined,
  repeat: TodoRepeatRule,
  repeatWeekday: number | null | undefined,
  todayKey: string,
  repeatMonthDay?: number | null,
): string {
  const baseKey =
    currentDueDate && currentDueDate >= todayKey ? currentDueDate : todayKey;
  const base = parseDateKey(baseKey) ?? new Date();

  if (repeat === "daily") {
    return formatLocalDateKey(addDaysToDate(base, 1));
  }
  if (repeat === "weekdays") {
    let next = addDaysToDate(base, 1);
    while (next.getDay() === 0 || next.getDay() === 6) {
      next = addDaysToDate(next, 1);
    }
    return formatLocalDateKey(next);
  }
  if (repeat === "weekly") {
    if (
      typeof repeatWeekday === "number" &&
      repeatWeekday >= 0 &&
      repeatWeekday <= 6
    ) {
      const diff = (repeatWeekday - base.getDay() + 7) % 7 || 7;
      return formatLocalDateKey(addDaysToDate(base, diff));
    }
    return formatLocalDateKey(addDaysToDate(base, 7));
  }
  if (repeat === "monthly") {
    const day = repeatMonthDay ?? base.getDate();
    const targetMonth = new Date(base.getFullYear(), base.getMonth() + 1, 1);
    const maxDay = new Date(
      targetMonth.getFullYear(),
      targetMonth.getMonth() + 1,
      0,
    ).getDate();
    return formatLocalDateKey(
      new Date(
        targetMonth.getFullYear(),
        targetMonth.getMonth(),
        Math.min(day, maxDay),
      ),
    );
  }
  return todayKey;
}
