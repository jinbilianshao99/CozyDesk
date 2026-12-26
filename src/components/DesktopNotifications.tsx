import { memo } from "react";
import { Bell, Check, Clock, Heart, X } from "lucide-react";
import { CARE } from "../lib/care";
import { useCareReminders } from "../lib/useCareReminders";
import { useFocusTimer } from "../lib/useFocusTimer";
import { useTodoReminders } from "../lib/useTodoReminders";
import { useDesktopStore } from "../stores/desktopStore";
import { useJournalStore } from "../stores/journalStore";

/**
 * Isolated background agent & desktop notification stack.
 * Keeps high-frequency store subscriptions (`todos`, `careReminders`,
 * `pomodoro.timer.endsAt`, `isFullscreenPaused`) out of root `App`.
 */
export const DesktopNotifications = memo(function DesktopNotifications() {
  const widgetsHidden = useDesktopStore((state) => state.widgetsHidden);
  const toggleTodo = useJournalStore((state) => state.toggleTodo);

  const care = useCareReminders();
  useFocusTimer();
  const { alerts: reminderAlerts, dismissAlert } = useTodoReminders();

  if (widgetsHidden || (care.alert.length === 0 && reminderAlerts.length === 0)) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-cozy-interactive="true"
      className="fixed bottom-5 right-5 z-[75] flex flex-col gap-2.5 max-w-[332px]"
    >
      {care.alert.length > 0 && (
        <div className="rounded-2xl cozy-opaque-popover border-[1.5px] border-cozy-mint-border shadow-journal px-3.5 py-3 text-xs text-cozy-cocoa flex items-start gap-2.5">
          <div className="w-7 h-7 rounded-xl bg-cozy-mint border border-cozy-mint-border flex items-center justify-center shrink-0 mt-0.5">
            <Heart className="w-3.5 h-3.5 text-cozy-sage" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold text-cozy-sage mb-1">
              贴心关爱提醒
            </div>
            <div className="space-y-1.5">
              {care.alert.map((type) => (
                <div key={type}>
                  <div className="font-semibold text-cozy-cocoa leading-snug">
                    {CARE[type].name}
                  </div>
                  <p className="mt-0.5 text-[11px] text-cozy-latte leading-relaxed">
                    {CARE[type].tip}
                  </p>
                </div>
              ))}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5 items-center text-[10px]">
              <button
                type="button"
                className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg bg-cozy-sage hover:brightness-95 text-cozy-paper font-semibold transition-all"
                onClick={care.dismiss}
              >
                <Check className="w-2.5 h-2.5" />
                知道了
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/55 border border-cozy-border text-cozy-cocoa font-medium transition-colors"
                onClick={care.snooze}
              >
                <Clock className="w-2.5 h-2.5 text-cozy-latte" />
                10 分钟后提醒
              </button>
              <button
                type="button"
                className="px-2 py-1 rounded-lg bg-cozy-paper hover:bg-cozy-beige border border-cozy-border/80 text-cozy-latte hover:text-cozy-cocoa transition-colors"
                onClick={() =>
                  useJournalStore
                    .getState()
                    .updateCare({ pausedUntil: Date.now() + 3600000 })
                }
              >
                暂停 1 小时
              </button>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭提醒"
            onClick={care.dismiss}
            className="text-cozy-latte hover:text-cozy-cocoa transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {reminderAlerts.map((alert) => (
        <div
          key={alert.id}
          className="rounded-2xl cozy-opaque-popover border-[1.5px] border-cozy-peach/70 shadow-journal px-3.5 py-2.5 flex items-start gap-2.5 text-cozy-cocoa"
        >
          <div className="w-7 h-7 rounded-xl bg-cozy-star/35 border border-cozy-star-stroke/50 flex items-center justify-center shrink-0 mt-0.5">
            <Bell className="w-3.5 h-3.5 text-cozy-cocoa" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-semibold text-cozy-coral">
              定时提醒 · {alert.timeLabel}
              {alert.tag ? ` · #${alert.tag}` : ""}
            </div>
            <div className="text-xs font-semibold truncate mt-0.5">
              {alert.title}
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const item = useJournalStore
                    .getState()
                    .todos.find((todo) => todo.id === alert.todoId);
                  if (item && !item.done) toggleTodo(item.id);
                  dismissAlert(alert.id);
                }}
                className="inline-flex items-center gap-0.5 px-2.5 py-0.5 rounded-lg bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[10px] font-semibold transition-colors"
              >
                <Check className="w-2.5 h-2.5" />
                标记完成
              </button>
              <button
                type="button"
                onClick={() => dismissAlert(alert.id)}
                className="px-2 py-0.5 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/55 border border-cozy-border text-[10px] text-cozy-latte hover:text-cozy-cocoa transition-colors"
              >
                知道了
              </button>
            </div>
          </div>
          <button
            type="button"
            aria-label="关闭提醒"
            onClick={() => dismissAlert(alert.id)}
            className="text-cozy-latte hover:text-cozy-cocoa transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
});
