import type {
  TodoPriority,
  TodoRepeatRule,
} from "../stores/journalStore";

export interface ParsedSmartTodo {
  text: string;
  dueDate: string | null;
  dueTime: string | null;
  remindAt: string | null;
  reminderEnabled: boolean;
  repeat: TodoRepeatRule;
  repeatWeekday: number | null;
  repeatMonthDay: number | null;
  priority: TodoPriority;
  tag: string | null;
  /** True when at least one smart attribute was extracted from natural text. */
  matched: boolean;
}

const WEEKDAY_MAP: Record<string, number> = {
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
};

const CN_DIGITS: Record<string, number> = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
};

export function formatLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysToDate(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

function parseCnNumber(raw: string): number | null {
  if (/^\d{1,2}$/.test(raw)) {
    return Number(raw);
  }
  if (raw === "十") return 10;
  if (raw.startsWith("十")) {
    const ones = CN_DIGITS[raw.slice(1)];
    return ones !== undefined ? 10 + ones : null;
  }
  if (raw.endsWith("十")) {
    const tens = CN_DIGITS[raw.slice(0, -1)];
    return tens !== undefined ? tens * 10 : null;
  }
  if (raw.includes("十")) {
    const [left, right] = raw.split("十");
    const tens = CN_DIGITS[left];
    const ones = CN_DIGITS[right];
    if (tens !== undefined && ones !== undefined) {
      return tens * 10 + ones;
    }
    return null;
  }
  return CN_DIGITS[raw] ?? null;
}

function nextWeekdayDate(now: Date, targetWeekday: number, forceNextWeek: boolean): Date {
  const todayDow = now.getDay();
  if (forceNextWeek) {
    // Monday-based next week offset: find Monday of next week, then add weekday offset.
    const daysToNextMonday = ((8 - todayDow) % 7) || 7;
    const targetOffsetFromMonday = (targetWeekday + 6) % 7;
    return addDaysToDate(now, daysToNextMonday + targetOffsetFromMonday);
  }
  const diff = (targetWeekday - todayDow + 7) % 7;
  return addDaysToDate(now, diff);
}

function validCalendarDate(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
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

function formatTimeHHMM(hour: number, minute: number): string | null {
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function adjustHourForPeriod(hour: number, period: string | undefined): number {
  if (!period) return hour;
  if (period === "下午" || period === "午后" || period === "傍晚" || period === "晚上" || period === "今晚" || period === "明晚") {
    if (hour >= 1 && hour <= 11) return hour + 12;
  }
  if (period === "中午") {
    if (hour >= 1 && hour <= 5) return hour + 12;
  }
  if (period === "凌晨" && hour === 12) {
    return 0;
  }
  return hour;
}

/**
 * Pure local rule-based parser for natural Chinese / ISO task phrases.
 * Examples:
 * - "明天下午3点提醒我交报告"
 * - "每周一早上9点部门例会"
 * - "今晚八点半提醒吃药 #生活 重要"
 */
export function parseSmartTodo(
  rawInput: string,
  now: Date = new Date(),
): ParsedSmartTodo {
  const original = rawInput.trim();
  let working = original;
  let dueDate: string | null = null;
  let dueTime: string | null = null;
  let reminderKeyword = false;
  let repeat: TodoRepeatRule = "none";
  let repeatMonthDay: number | null = null;
  let repeatWeekday: number | null = null;
  let priority: TodoPriority = "normal";
  let tag: string | null = null;
  let matched = false;

  // 1. Priority markers (#紧急 / 紧急 / !! / #重要 / 重要 / !)
  const urgentMatch = working.match(/(?:^|\s)(?:#?紧急|!!)(?=\s|$)/);
  if (urgentMatch) {
    priority = "urgent";
    matched = true;
    working = working.replace(urgentMatch[0], " ");
  } else {
    const importantMatch = working.match(/(?:^|\s)(?:#?重要|!)(?=\s|$)/);
    if (importantMatch) {
      priority = "important";
      matched = true;
      working = working.replace(importantMatch[0], " ");
    }
  }

  // 2. Hashtag custom category (#工作 #学习 #生活 #购物 ...)
  const tagMatch = working.match(/#([\u4e00-\u9fa5A-Za-z0-9_-]{1,10})/);
  if (tagMatch) {
    tag = tagMatch[1];
    matched = true;
    working = working.replace(tagMatch[0], " ");
  }

  // 3. Repeat rules
  const weeklyDayMatch = working.match(/每(?:周|星期|礼拜)([一二三四五六日天])/);
  if (weeklyDayMatch) {
    const dow = WEEKDAY_MAP[weeklyDayMatch[1]];
    if (dow !== undefined) {
      repeat = "weekly";
      repeatWeekday = dow;
      dueDate = formatLocalDateKey(nextWeekdayDate(now, dow, false));
      matched = true;
      working = working.replace(weeklyDayMatch[0], " ");
    }
  } else if (/每工作日|工作日|周一(?:到|至)周五/.test(working)) {
    const m = working.match(/每工作日|工作日|周一(?:到|至)周五/);
    if (m) {
      repeat = "weekdays";
      matched = true;
      working = working.replace(m[0], " ");
      // Next weekday (Mon-Fri)
      const dow = now.getDay();
      const offset = dow === 6 ? 2 : dow === 0 ? 1 : 0;
      dueDate = formatLocalDateKey(addDaysToDate(now, offset));
    }
  } else if (/每天|每日/.test(working)) {
    const m = working.match(/每天|每日/);
    if (m) {
      repeat = "daily";
      dueDate = formatLocalDateKey(now);
      matched = true;
      working = working.replace(m[0], " ");
    }
  } else if (/每周|每星期|每礼拜/.test(working)) {
    const m = working.match(/每周|每星期|每礼拜/);
    if (m) {
      repeat = "weekly";
      repeatWeekday = now.getDay();
      dueDate = formatLocalDateKey(now);
      matched = true;
      working = working.replace(m[0], " ");
    }
  } else if (/每月/.test(working)) {
    const monthlyDayMatch = working.match(/每月(\d{1,2})[日号]?/);
    if (monthlyDayMatch) {
      const targetDay = Math.max(1, Math.min(31, Number(monthlyDayMatch[1])));
      repeatMonthDay = targetDay;
      const offset = now.getDate() > targetDay ? 1 : 0;
      const month = now.getMonth() + offset;
      const last = new Date(now.getFullYear(), month + 1, 0).getDate();
      const dt = new Date(now.getFullYear(), month, Math.min(targetDay, last));
      repeat = "monthly";
      dueDate = formatLocalDateKey(dt);
      matched = true;
      working = working.replace(monthlyDayMatch[0], " ");
    } else {
      repeat = "monthly";
      dueDate = formatLocalDateKey(now);
      matched = true;
      working = working.replace(/每月/, " ");
    }
  }

  // 4. Relative & explicit dates (if not already set by repeat weekday)
  let impliedPeriod: string | undefined;
  if (!dueDate) {
    const relMatch = working.match(
      /(大后天|后天|明天|明日|明早|明晚|今天|今日|今早|今晚)/,
    );
    if (relMatch) {
      const token = relMatch[1];
      if (token === "今天" || token === "今日" || token === "今早" || token === "今晚") {
        dueDate = formatLocalDateKey(now);
        if (token === "今早") impliedPeriod = "早上";
        if (token === "今晚") impliedPeriod = "晚上";
      } else if (token === "明天" || token === "明日" || token === "明早" || token === "明晚") {
        dueDate = formatLocalDateKey(addDaysToDate(now, 1));
        if (token === "明早") impliedPeriod = "早上";
        if (token === "明晚") impliedPeriod = "晚上";
      } else if (token === "后天") {
        dueDate = formatLocalDateKey(addDaysToDate(now, 2));
      } else if (token === "大后天") {
        dueDate = formatLocalDateKey(addDaysToDate(now, 3));
      }
      matched = true;
      working = working.replace(relMatch[0], " ");
    } else {
      const weekdayMatch = working.match(
        /(下周|下星期|下礼拜|本周|这周|周|星期|礼拜)([一二三四五六日天])/,
      );
      if (weekdayMatch) {
        const dow = WEEKDAY_MAP[weekdayMatch[2]];
        if (dow !== undefined) {
          const isNextWeek = weekdayMatch[1].startsWith("下");
          dueDate = formatLocalDateKey(nextWeekdayDate(now, dow, isNextWeek));
          matched = true;
          working = working.replace(weekdayMatch[0], " ");
        }
      } else {
        const isoMatch = working.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
        if (isoMatch) {
          const dt = validCalendarDate(
            Number(isoMatch[1]),
            Number(isoMatch[2]),
            Number(isoMatch[3]),
          );
          if (dt) {
            dueDate = formatLocalDateKey(dt);
            matched = true;
            working = working.replace(isoMatch[0], " ");
          }
        } else {
          const mdMatch = working.match(/(\d{1,2})月(\d{1,2})[日号]/);
          if (mdMatch) {
            const month = Number(mdMatch[1]);
            const day = Number(mdMatch[2]);
            let dt = validCalendarDate(now.getFullYear(), month, day);
            if (dt) {
              const todayStart = new Date(
                now.getFullYear(),
                now.getMonth(),
                now.getDate(),
              );
              if (dt < todayStart) {
                dt = validCalendarDate(now.getFullYear() + 1, month, day) ?? dt;
              }
              dueDate = formatLocalDateKey(dt);
              matched = true;
              working = working.replace(mdMatch[0], " ");
            }
          }
        }
      }
    }
  }

  // 5. Time expressions: e.g. 下午3点半, 早上9点, 晚上八点15分, 15:30
  const colonTimeMatch = working.match(
    /(凌晨|清晨|早上|早晨|上午|中午|下午|午后|傍晚|晚上)?\s*(\d{1,2})[:：](\d{2})/,
  );
  if (colonTimeMatch) {
    const period = colonTimeMatch[1] ?? impliedPeriod;
    const rawHour = Number(colonTimeMatch[2]);
    const minute = Number(colonTimeMatch[3]);
    const adjustedHour = adjustHourForPeriod(rawHour, period);
    const formatted = formatTimeHHMM(adjustedHour, minute);
    if (formatted) {
      dueTime = formatted;
      matched = true;
      working = working.replace(colonTimeMatch[0], " ");
    }
  } else {
    const cnTimeMatch = working.match(
      /(凌晨|清晨|早上|早晨|上午|中午|下午|午后|傍晚|晚上)?\s*(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})点(半|一刻|三刻|(\d{1,2}|[零〇一二两三四五六七八九十]{1,3})分?)?/,
    );
    if (cnTimeMatch) {
      const period = cnTimeMatch[1] ?? impliedPeriod;
      const parsedHour = parseCnNumber(cnTimeMatch[2]);
      let minute = 0;
      const minToken = cnTimeMatch[3];
      if (minToken === "半") minute = 30;
      else if (minToken === "一刻") minute = 15;
      else if (minToken === "三刻") minute = 45;
      else if (cnTimeMatch[4]) {
        const parsedMin = parseCnNumber(cnTimeMatch[4]);
        if (parsedMin !== null) minute = parsedMin;
      }
      if (parsedHour !== null) {
        const adjustedHour = adjustHourForPeriod(parsedHour, period);
        const formatted = formatTimeHHMM(adjustedHour, minute);
        if (formatted) {
          dueTime = formatted;
          matched = true;
          working = working.replace(cnTimeMatch[0], " ");
        }
      }
    }
  }

  // 6. Reminder phrasing ("提醒我..." / "提醒...")
  if (/提醒我?/.test(working)) {
    reminderKeyword = true;
    matched = true;
    working = working.replace(/提醒我?/g, " ");
  }

  // Clean residual leading/trailing filler words and whitespace
  const cleaned = working
    .replace(/\s+/g, " ")
    .replace(/^[，,、。：:\-\s]+|[，,、。：:\-\s]+$/g, "")
    .replace(/^(?:要|去|记得)\s*/, "")
    .trim();

  // If a time or reminder was specified without a date, default to today.
  if ((dueTime || reminderKeyword) && !dueDate) {
    dueDate = formatLocalDateKey(now);
  }

  const reminderEnabled = Boolean(dueTime && (reminderKeyword || dueTime !== null));

  return {
    text: cleaned || original,
    dueDate,
    dueTime,
    remindAt: dueTime,
    reminderEnabled,
    repeat,
    repeatWeekday,
    repeatMonthDay,
    priority,
    tag,
    matched,
  };
}
