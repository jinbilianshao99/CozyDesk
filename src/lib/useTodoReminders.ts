import { useCallback, useEffect, useMemo, useState } from "react";
import { useDesktopStore } from "../stores/desktopStore";
import { sendGentleNotification } from "./desktopBridge";
import { useLocalDay } from "./localDay";
import { formatLocalDateKey } from "./smartTodoParser";
import { parseDateKey } from "./smartTodoUtils";
import { useJournalStore } from "../stores/journalStore";

export interface ActiveReminderAlert {
  id: string;
  todoId: string;
  title: string;
  timeLabel: string;
  tag?: string | null;
}

function toScheduledTimestamp(dateKey: string, hhmm: string): number | null {
  const dt = parseDateKey(dateKey);
  if (!dt) return null;
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isInteger(h) || !Number.isInteger(m)) return null;
  return new Date(
    dt.getFullYear(),
    dt.getMonth(),
    dt.getDate(),
    h,
    m,
    0,
    0,
  ).getTime();
}

/**
 * Lightweight event-driven reminder scheduler and midnight auto-postpone hook.
 * Schedules zero timers when no active timed reminders exist.
 */
export function useTodoReminders() {
  const today = useLocalDay();
  const todayKey = useMemo(() => formatLocalDateKey(today), [today]);

  const hydrated = useJournalStore((state) => state.hydrated);
  const todos = useJournalStore((state) => state.todos);
  const autoPostpone = useJournalStore(
    (state) => state.todoSettings.autoPostpone,
  );
  const postponeOverdueTodos = useJournalStore(
    (state) => state.postponeOverdueTodos,
  );
  const markTodosReminded = useJournalStore((state) => state.markTodosReminded);

  const [alerts, setAlerts] = useState<ActiveReminderAlert[]>([]);

  // Auto-postpone overdue todos on startup and midnight rollover if enabled.
  useEffect(() => {
    if (!hydrated || !autoPostpone) return;
    postponeOverdueTodos(todayKey, true);
  }, [hydrated, autoPostpone, todayKey, postponeOverdueTodos]);

  useEffect(() => {
    if (!hydrated) return;

    // A completion, reschedule or restore can invalidate an already visible alert.
    setAlerts((prev) => {
      if (!prev.length) return prev;
      return prev.flatMap((alert) => {
        const todo = todos.find((item) => item.id === alert.todoId);
        if (!todo || todo.done || !todo.reminderEnabled || todo.lastRemindedKey !== todayKey + " " + alert.timeLabel) return [];
        return [{ ...alert, title: todo.text, tag: todo.tag }];
      });
    });

    // The shared local-day hook re-arms tomorrow's entries at midnight.
    const armed = todos.flatMap((item) => {
      if (item.done || !item.reminderEnabled || (item.dueDate ?? todayKey) !== todayKey) return [];
      const time = item.remindAt ?? item.dueTime;
      if (!time) return [];
      const reminderKey = todayKey + " " + time;
      if (item.lastRemindedKey === reminderKey) return [];
      const scheduledAt = toScheduledTimestamp(todayKey, time);
      return scheduledAt === null ? [] : [{ item, time, scheduledAt, reminderKey }];
    });
    if (!armed.length) return;

    let timerId: number | undefined;
    const checkAndSchedule = () => {
      window.clearTimeout(timerId);
      if (useJournalStore.getState().todos !== todos || formatLocalDateKey(new Date()) !== todayKey) return;
      const now = Date.now();
      let earliest = Infinity;
      const due = new Map<string, string>();
      const pending: ActiveReminderAlert[] = [];
      for (const { item, time, scheduledAt, reminderKey } of armed) {
        if (scheduledAt > now) {
          earliest = Math.min(earliest, scheduledAt);
          continue;
        }
        due.set(item.id, reminderKey);
        if (pending.length < 3) {
          pending.push({
            id: item.id + ":" + reminderKey,
            todoId: item.id,
            title: item.text,
            timeLabel: time,
            tag: item.tag,
          });
        }
      }

      if (due.size) {
        // One state update and one OS notification, even after a long sleep.
        markTodosReminded(due);
        setAlerts((prev) => [...prev, ...pending].slice(-3));
        if (!useDesktopStore.getState().widgetsHidden) {
          const first = pending[0];
          const body = due.size > 1 ? "有 " + due.size + " 项待办到点了，请查看待办清单。"
            : (first.tag ? "[" + first.tag + "] " : "") + first.title + "（" + first.timeLabel + "）";
          void sendGentleNotification("CozyDesk 待办提醒", body).catch(() => {});
        }
        return; // The changed todos array schedules the next effect.
      }
      if (Number.isFinite(earliest)) {
        const waitMs = Math.max(500, Math.min(earliest - now + 250, 60_000));
        timerId = window.setTimeout(checkAndSchedule, waitMs);
      }
    };

    checkAndSchedule();

    const onWake = () => {
      if (!document.hidden) checkAndSchedule();
    };
    window.addEventListener("focus", onWake);
    document.addEventListener("visibilitychange", onWake);

    return () => {
      window.clearTimeout(timerId);
      window.removeEventListener("focus", onWake);
      document.removeEventListener("visibilitychange", onWake);
    };
  }, [hydrated, todos, todayKey, markTodosReminded]);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  return { alerts, dismissAlert };
}
