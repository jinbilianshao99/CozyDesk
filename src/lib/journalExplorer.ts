import type { JournalStoreData, TodoItem } from "../stores/journalStore";
import { addDaysToDate, formatLocalDateKey } from "./smartTodoParser";

export const kindNames = {
  todo: "待办", memo: "便签", calendar: "月历", schedule: "日程",
  plan: "计划", countdown: "倒数日",
} as const;

export type Kind = keyof typeof kindNames;
export type Scope = "all" | Kind;
export type Status = "all" | "pending" | "done" | "overdue";
export type Sources = Pick<JournalStoreData, "todos" | "memos" | "calendarCheckIns" |
  "scheduleItems" | "plans" | "countdowns">;

export interface Entry {
  kind: Kind;
  id: string;
  title: string;
  body: string;
  date?: string;
  time?: string;
  completed?: string;
  done?: boolean;
  todo?: TodoItem;
}

const stamps = { heart: "爱心", star: "星星", cake: "蛋糕", snowflake: "雪花", flower: "花朵" };

function localKey(timestamp?: number | null) {
  if (timestamp == null) return undefined;
  const d = new Date(timestamp);
  return Number.isFinite(d.getTime()) ? formatLocalDateKey(d) : undefined;
}

export function entriesOf(data: Sources): Entry[] {
  const rows: Entry[] = [];
  for (const todo of data.todos) {
    rows.push({
      kind: "todo", id: todo.id, title: todo.text, done: todo.done, todo,
      date: todo.dueDate ?? undefined, time: todo.dueTime ?? undefined,
      completed: todo.done ? localKey(todo.completedAt) : undefined,
      body: [todo.tag && "#" + todo.tag, todo.priority === "urgent" ? "紧急" :
        todo.priority === "important" ? "重要" : "", todo.category === "today" ? "今日待办" : "长期待办"]
        .filter(Boolean).join(" · "),
    });
  }
  for (const memo of data.memos) {
    rows.push({kind: "memo", id: memo.id, title: memo.title || "无标题便签",
      body: memo.content, date: localKey(memo.updatedAt)});
  }
  for (const [date, item] of Object.entries(data.calendarCheckIns)) {
    const stamp = item.stamp && stamps[item.stamp];
    rows.push({kind:"calendar", id:date, date, title: stamp ? stamp + "打卡" : "月历备忘", body:item.note});
  }
  for (const item of data.scheduleItems) {
    rows.push({kind:"schedule", id:item.id, title:item.title, done:!!item.done,
      date:item.date, time:item.startTime, body:item.endTime ? "结束时间 " + item.endTime : ""});
  }
  for (const plan of data.plans) {
    rows.push({kind:"plan", id:plan.id, title:plan.title, body:"进度 " + plan.stars + " / 5 星"});
  }
  for (const item of data.countdowns) {
    rows.push({kind:"countdown", id:item.id, date:item.targetDate, title:item.title, body:""});
  }
  return rows;
}

export const rowKey = (entry: Entry) => entry.kind + ":" + entry.id;
export const overdue = (entry: Entry, today: string) =>
  entry.done === false && !!entry.date && entry.date < today;

// Normalize only while the search dialog is open. Never write queries to the store.
const fold = (s: string) => s.normalize("NFKC").toLowerCase();
export function indexEntries(entries: Entry[], includeText: boolean) {
  return entries.map((entry) => ({
    entry, text: includeText ? fold([entry.title, entry.body, entry.date, entry.time, entry.completed,
      entry.todo?.subtasks?.map((s) => s.text).join(" ")].join(" ")) : "",
  }));
}

export function searchEntries(index: ReturnType<typeof indexEntries>, query: string, scope: Scope,
  status: Status, today: string) {
  const words = fold(query).trim().split(/\s+/).filter(Boolean);
  const matches: Entry[] = [];
  for (const {entry, text} of index) {
    if (scope !== "all" && scope !== entry.kind) continue;
    if (status === "done" && !entry.done) continue;
    if (status === "pending" && entry.done !== false) continue;
    if (status === "overdue" && !overdue(entry, today)) continue;
    if (words.every((w) => text.includes(w))) matches.push(entry);
  }
  return matches;
}

export function weekOf(entries: Entry[], today: Date, offset: number) {
  const monday = addDaysToDate(today, offset * 7 - (today.getDay() + 6) % 7);
  const days = Array.from({length: 7}, (_, i) => ({
    key: formatLocalDateKey(addDaysToDate(monday, i)),
    entries: [] as Entry[],
    completed: 0,
  }));
  const byDate = new Map(days.map((d) => [d.key, d]));
  const completed: Entry[] = [];
  const pending: Entry[] = [];
  const schedules: Entry[] = [];
  for (const entry of entries) {
    if (entry.kind === "memo" || entry.kind === "plan") continue;
    // A completed todo belongs to the day it was completed, not both that day and its deadline.
    const date = entry.completed ?? entry.date;
    const day = date && byDate.get(date);
    if (!day) continue;
    day.entries.push(entry);
    if (entry.kind === "todo") {
      if (entry.completed) {
        day.completed++;
        completed.push(entry);
      } else if (!entry.done) pending.push(entry);
    }
    if (entry.kind === "schedule") schedules.push(entry);
  }
  const timeOrder = (a: Entry, b: Entry) => (a.time ?? "").localeCompare(b.time ?? "");
  for (const day of days) day.entries.sort(timeOrder);
  const ordered = days.flatMap((day) => day.entries);
  return { days, ordered, completed, pending, schedules };
}

export function weeklyReport(week: ReturnType<typeof weekOf>, focusMinutes: number) {
  const lines = ["每周回顾  " + week.days[0].key + " 至 " + week.days[6].key,
    "完成待办 " + week.completed.length + " 项，待完成 " + week.pending.length +
      " 项，日程 " + week.schedules.length + " 项，专注 " + focusMinutes + " 分钟"];
  for (const day of week.days) {
    const items = day.entries.filter((e) => e.kind === "schedule" ||
      (e.kind === "todo" && (!e.done || e.completed)));
    if (!items.length) continue;
    lines.push("", day.key);
    for (const e of items) {
      lines.push([e.done ? "[已完成]" : "[待完成]", kindNames[e.kind], e.completed ? undefined : e.time,
        e.title.replace(/\s+/g, " ")].filter(Boolean).join(" "));
    }
  }
  return lines.join("\n");
}
