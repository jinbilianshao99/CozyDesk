import { useCallback, useEffect, useMemo, useState } from "react";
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
  const markTodoReminded = useJournalStore((state) => state.markTodoReminded);

  const [alerts, setAlerts] = useState<ActiveReminderAlert[]>([]);

  // Auto-postpone overdue todos on startup and midnight rollover if enabled.
  useEffect(() => {
    if (!hydrated || !autoPostpone) return;
    postponeOverdueTodos(todayKey, true);
  }, [hydrated, autoPostpone, todayKey, postponeOverdueTodos]);

  useEffect(() => {
    if (!hydrated) return;

    const armed = todos
      .filter(
        (item) =>
          !item.done &&
          Boolean(item.reminderEnabled) &&
          Boolean(item.remindAt || item.dueTime),
      )
      .map((item) => {
        const dateKey = item.dueDate ?? todayKey;
        const time = item.remindAt ?? item.dueTime ?? "";
        const scheduledAt = toScheduledTimestamp(dateKey, time);
        return { item, dateKey, time, scheduledAt };
      })
      .filter(
        (entry): entry is typeof entry & { scheduledAt: number } =>
          entry.scheduledAt !== null,
      );

    if (armed.length === 0) return;

    let timerId: number | undefined;

    const checkAndSchedule = () => {
      window.clearTimeout(timerId);
      const now = Date.now();
      let earliestFutureMs = Number.POSITIVE_INFINITY;

      for (const { item, dateKey, time, scheduledAt } of armed) {
        const reminderKey = `${dateKey} ${time}`;
        if (item.lastRemindedKey === reminderKey) continue;

        // Fire reminders due now (or within the current day if app woke from sleep).
        if (scheduledAt <= now) {
          if (dateKey === todayKey) {
            markTodoReminded(item.id, reminderKey);
            const body = item.tag
              ? `[${item.tag}] ${item.text}（${time}）`
              : `${item.text}（${time}）`;
            void sendGentleNotification("CozyDesk 待办提醒", body).catch(
              () => {},
            );
            setAlerts((prev) => {
              if (prev.some((a) => a.id === `${item.id}:${reminderKey}`)) {
                return prev;
              }
              return [
                ...prev.slice(-2),
                {
                  id: `${item.id}:${reminderKey}`,
                  todoId: item.id,
                  title: item.text,
                  timeLabel: time,
                  tag: item.tag,
                },
              ];
            });
          }
        } else {
          const delay = scheduledAt - now;
          if (delay < earliestFutureMs) {
            earliestFutureMs = delay;
          }
        }
      }

      if (Number.isFinite(earliestFutureMs)) {
        // Clamp sleep interval to <= 60s so clock jumps / sleep wake stay accurate.
        const waitMs = Math.max(500, Math.min(earliestFutureMs + 250, 60_000));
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
  }, [hydrated, todos, todayKey, markTodoReminded]);

  const dismissAlert = useCallback((id: string) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  return { alerts, dismissAlert };
}
