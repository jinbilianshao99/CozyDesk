import { useEffect, useRef, useState } from "react";
import { useJournalStore } from "../stores/journalStore";
import { useDesktopStore } from "../stores/desktopStore";
import { CARE, CARE_TYPES, careWindow, type CareType } from "./care";
import { sendGentleNotification } from "./desktopBridge";

const MINUTE = 60_000;

export function useCareReminders() {
  const settings = useJournalStore((s) => s.careReminders);
  const enabled = useJournalStore((s) => s.hydrated);
  const hidden = useDesktopStore((s) => s.widgetsHidden || s.isFullscreenPaused);
  const [alert, setAlert] = useState<CareType[]>([]);
  const dismiss = useRef<() => void>(() => {});
  const snooze = useRef<() => void>(() => {});

  useEffect(() => {
    setAlert([]);
    const types = CARE_TYPES.filter((type) => settings.intervals[type] > 0);
    function showStatus(caption: string) {
      if (caption !== useDesktopStore.getState().careStatus) useDesktopStore.setState({careStatus: caption});
    }
    if (!enabled || hidden || !types.length) {
      showStatus(hidden ? "隐私或全屏模式下暂不提醒" : "");
      return;
    }

    const due = new Map<CareType, number>();
    let active: CareType[] = [];
    let timer: number;
    let expires = 0;
    let scheduled = 0;
    let shift = 0;
    let lastCheck = 0;
    const clear = () => {
      active = [];
      expires = 0;
      setAlert([]);
    };
    function schedule(at: number) {
      scheduled = at;
      timer = window.setTimeout(check, Math.max(1, at - Date.now()));
    }
    function check() {
      window.clearTimeout(timer);
      const now = Date.now();
      const windowTime = careWindow(settings, now);
      if (!windowTime) return;
      // Drop missed intervals after sleep or a clock change. Never replay a backlog.
      if (shift !== windowTime.start || now < lastCheck || now - scheduled > 2 * MINUTE) {
        due.clear();
        clear();
        shift = windowTime.start;
      }
      lastCheck = now;
      const from = Math.max(shift, settings.pausedUntil);
      if (now < from) {
        showStatus("开始计时 · " + new Date(from).toLocaleString([], {weekday:"short", hour:"2-digit", minute:"2-digit"}));
        schedule(from);
        return;
      }
      if (expires && expires <= now) clear();
      const ready: CareType[] = [];
      for (const type of types) {
        const deadline = due.get(type);
        if (deadline && deadline > now) continue;
        if (deadline) ready.push(type);
        due.set(type, now + settings.intervals[type] * MINUTE);
      }
      if (ready.length) {
        active = [...new Set([...active, ...ready])];
        setAlert(active);
        expires = now + 2 * MINUTE;
        void sendGentleNotification(
          ready.map((type) => CARE[type].name).join(" · "),
          ready.map((type) => CARE[type].tip).join("。"),
        ).catch(() => { /* The desktop card remains available without OS permission. */ });
      }
      const next = Math.min(...due.values());
      const names = types.filter((type) => due.get(type) === next).map((type) => CARE[type].name);
      showStatus(next < windowTime.end
        ? "下次提醒 · " + new Date(next).toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"}) + " · " + names.join("、")
        : "本时段内不再提醒");
      schedule(Math.min(windowTime.end, next, expires || Infinity));
    }
    dismiss.current = clear;
    snooze.current = () => {
      for (const type of active) due.set(type, Date.now() + 10 * MINUTE);
      clear();
      check();
    };
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [settings, enabled, hidden]);

  return { alert, dismiss: () => dismiss.current(), snooze: () => snooze.current() };
}
