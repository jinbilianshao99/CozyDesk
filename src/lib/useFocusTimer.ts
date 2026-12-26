import { useEffect } from "react";
import { useJournalStore } from "../stores/journalStore";
import { useDesktopStore } from "../stores/desktopStore";
import { sendGentleNotification } from "./desktopBridge";

// The deadline belongs to the journal, independent of the widget's visibility.
export function useFocusTimer() {
  const end = useJournalStore((s) => s.pomodoro.timer?.endsAt);
  useEffect(() => {
    if (!end) return;
    let task: number;
    function check() {
      window.clearTimeout(task);
      const journal = useJournalStore.getState();
      if (!end || journal.pomodoro.timer?.endsAt !== end) return;
      const left = end - Date.now();
      if (left > 0) {
        task = window.setTimeout(check, Math.min(left, 120 * 60000));
        return;
      }
      const phase = journal.finishTimer();
      if (!phase) return;
      const desktop = useDesktopStore.getState();
      const text = phase === "focus" ? "一杯专注完成，起来伸个懒腰吧" : "休息结束，准备开始下一杯专注吧";
      desktop.recordInteraction(text);
      if (!desktop.widgetsHidden && left > -60000) {
        void sendGentleNotification("CozyDesk 热可可番茄钟", text).catch(() => {});
      }
    }
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(task);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [end]);
}
