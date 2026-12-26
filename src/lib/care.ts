export const CARE_TYPES = ["stretch", "water", "eyes"] as const;
export type CareType = (typeof CARE_TYPES)[number];
export const CARE = {
  stretch: { name: "久坐提醒", tip: "起身走一走，活动一下肩颈", minutes: 60 },
  water: { name: "喝水提醒", tip: "喝口水，给自己一点休息时间", minutes: 45 },
  eyes: { name: "护眼提醒", tip: "望望远处，放松眼睛", minutes: 20 },
};

export interface CareSettings {
  intervals: Record<CareType, number>;
  start: string;
  end: string;
  weekdays: boolean;
  pausedUntil: number;
}

export function normalizeCare(raw?: unknown): CareSettings {
  const obj = (raw ?? {}) as Partial<CareSettings>;
  const validTime = (time?: string): time is string => typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  const intervals = { stretch: 0, water: 0, eyes: 0 };
  for (const type of CARE_TYPES) {
    const minutes = obj.intervals?.[type] ?? 0;
    if (Number.isInteger(minutes) && minutes >= 5 && minutes <= 180) intervals[type] = minutes;
  }
  const pause = obj.pausedUntil ?? 0;
  const now = Date.now();
  return {
    intervals,
    start: validTime(obj.start) ? obj.start : "09:00",
    end: validTime(obj.end) ? obj.end : "18:00",
    weekdays: obj.weekdays === true,
    pausedUntil: Number.isSafeInteger(pause) && pause > now && pause <= now + 3600000 ? pause : 0,
  };
}

// Anchor overnight shifts to the day they start, including Friday evenings.
export function careWindow(settings: CareSettings, now: number) {
  const [sh, sm] = settings.start.split(":").map(Number);
  const [eh, em] = settings.end.split(":").map(Number);
  const date = new Date(now);
  for (let offset = -1; offset <= 7; offset++) {
    const start = new Date(date);
    start.setDate(date.getDate() + offset);
    start.setHours(sh, sm, 0, 0);
    if (settings.weekdays && [0, 6].includes(start.getDay())) continue;
    const end = new Date(start);
    if (settings.end <= settings.start) end.setDate(end.getDate() + 1);
    end.setHours(eh, em, 0, 0);
    if (end.getTime() > now) return { start: start.getTime(), end: end.getTime() };
  }
  return null;
}
