import { memo, useMemo, useState } from "react";
import {
  Bell,
  CalendarClock,
  Check,
  Clock,
  Plus,
  Trash2,
} from "lucide-react";
import { JournalCard } from "../JournalCard";
import { RibbonBowSticker } from "../HandDrawnStickers";
import { useLocalDay } from "../../lib/localDay";
import { formatLocalDateKey } from "../../lib/smartTodoParser";
import { useDesktopStore } from "../../stores/desktopStore";
import {
  useJournalStore,
  type PlanDotColor,
} from "../../stores/journalStore";

const DOT_COLOR_CLASS: Record<PlanDotColor, string> = {
  pink: "bg-cozy-peach",
  green: "bg-cozy-sage",
  blue: "bg-cozy-sky",
  purple: "bg-cozy-lavender",
  yellow: "bg-cozy-star-stroke",
};

const COLOR_OPTIONS: ReadonlyArray<PlanDotColor> = [
  "pink",
  "blue",
  "green",
  "yellow",
  "purple",
];

type TimelineEntry =
  | {
      source: "schedule";
      id: string;
      time: string;
      endTime?: string | null;
      title: string;
      color: PlanDotColor;
      done: boolean;
    }
  | {
      source: "todo";
      id: string;
      time: string;
      title: string;
      tag?: string | null;
      reminderEnabled?: boolean;
      done: boolean;
    };

export const ScheduleWidget = memo(function ScheduleWidget() {
  const today = useLocalDay();
  const todayKey = useMemo(() => formatLocalDateKey(today), [today]);

  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const scheduleItems = useJournalStore((state) => state.scheduleItems);
  const todos = useJournalStore((state) => state.todos);
  const todayCheckIn = useJournalStore(
    (state) => state.calendarCheckIns[todayKey],
  );
  const addScheduleItem = useJournalStore((state) => state.addScheduleItem);
  const toggleScheduleItem = useJournalStore(
    (state) => state.toggleScheduleItem,
  );
  const deleteScheduleItem = useJournalStore(
    (state) => state.deleteScheduleItem,
  );
  const toggleTodo = useJournalStore((state) => state.toggleTodo);

  const [startTime, setStartTime] = useState("09:00");
  const [title, setTitle] = useState("");
  const [color, setColor] = useState<PlanDotColor>("pink");

  const dateSubtitle = useMemo(() => {
    const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
    return `${today.getMonth() + 1}月${today.getDate()}日 ${weekdays[today.getDay()]}`;
  }, [today]);

  const timeline = useMemo<TimelineEntry[]>(() => {
    const entries: TimelineEntry[] = [];
    for (const item of scheduleItems) {
      if (item.date !== todayKey) continue;
      entries.push({
        source: "schedule",
        id: item.id,
        time: item.startTime,
        endTime: item.endTime,
        title: item.title,
        color: item.color,
        done: Boolean(item.done),
      });
    }
    for (const todo of todos) {
      const time = todo.dueTime ?? todo.remindAt;
      if (!time) continue;
      if (todo.dueDate && todo.dueDate !== todayKey) continue;
      if (!todo.dueDate && todo.category !== "today") continue;
      entries.push({
        source: "todo",
        id: todo.id,
        time,
        title: todo.text,
        tag: todo.tag,
        reminderEnabled: todo.reminderEnabled,
        done: todo.done,
      });
    }
    entries.sort((a, b) => a.time.localeCompare(b.time));
    return entries;
  }, [scheduleItems, todos, todayKey]);

  const completedCount = useMemo(
    () => timeline.filter((e) => e.done).length,
    [timeline],
  );
  const nextPendingKey = useMemo(() => {
    const next = timeline.find((e) => !e.done);
    return next ? `${next.source}:${next.id}` : null;
  }, [timeline]);

  const handleAdd = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    addScheduleItem({
      date: todayKey,
      startTime,
      title: trimmed,
      color,
    });
    setTitle("");
    recordInteraction(`今日日程：添加 ${startTime} ${trimmed}`);
  };

  return (
    <JournalCard
      title="今日日程"
      subtitle={dateSubtitle}
      icon={CalendarClock}
      accent="sky"
      layoutLocked={layoutLocked}
      cornerSticker={<RibbonBowSticker className="w-9 h-7 rotate-[8deg]" />}
      bodyClassName="p-3 gap-2"
    >
      {/* Quick add timeline block */}
      <div className="flex flex-col gap-1.5 shrink-0">
        <div className="flex items-center gap-1">
          <input
            type="time"
            aria-label="日程开始时间"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value || "09:00")}
            className="w-[74px] rounded-xl bg-cozy-beige/55 border border-cozy-border px-1.5 py-1 text-[11px] font-display text-cozy-cocoa focus:outline-none focus:border-cozy-peach shrink-0"
          />
          <input
            type="text"
            maxLength={50}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAdd();
            }}
            placeholder="添加今日日程安排..."
            className="flex-1 min-w-0 rounded-xl bg-cozy-beige/55 border border-cozy-border px-2 py-1 text-xs text-cozy-cocoa placeholder:text-cozy-latte/80 focus:outline-none focus:border-cozy-peach select-text"
          />
          <button
            type="button"
            aria-label="添加日程"
            onClick={handleAdd}
            className="w-7 h-7 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper flex items-center justify-center shadow-journal-sm transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between px-0.5 text-[10px] text-cozy-latte">
          <div className="flex items-center gap-1.5">
            <span>色标：</span>
            {COLOR_OPTIONS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`选择色标 ${c}`}
                onClick={() => setColor(c)}
                className={`w-3 h-3 rounded-full ${DOT_COLOR_CLASS[c]} transition-transform ${
                  color === c
                    ? "scale-125 ring-2 ring-cozy-peach ring-offset-1 ring-offset-cozy-paper"
                    : "opacity-75 hover:opacity-100"
                }`}
              />
            ))}
          </div>
          <span>
            {timeline.length > 0
              ? `已完成 ${completedCount}/${timeline.length}`
              : "共 0 项安排"}
          </span>
        </div>
      </div>

      {/* All-day calendar check-in note */}
      {todayCheckIn?.note?.trim() && (
        <div className="px-2.5 py-1 rounded-lg bg-cozy-sakura/35 border border-cozy-peach/35 text-[10px] text-cozy-cocoa truncate shrink-0">
          全天备忘：{todayCheckIn.note}
        </div>
      )}

      {/* Timeline list */}
      <div className="flex-1 min-h-0 overflow-y-auto rounded-xl bg-cozy-paper/65 border border-cozy-border/75 p-2.5">
        {timeline.length === 0 ? (
          <div className="h-full min-h-[110px] flex flex-col items-center justify-center gap-1 text-center text-[11px] text-cozy-latte">
            <Clock className="w-5 h-5 text-cozy-peach/65" />
            <span>今天还没有时间轴安排</span>
            <span className="text-[10px]">
              添加日程，或在待办中输入具体时间自动同步
            </span>
          </div>
        ) : (
          <ol className="relative border-l-[1.5px] border-cozy-border/90 ml-2 pl-3 space-y-2">
            {timeline.map((entry) => {
              const isTodo = entry.source === "todo";
              const entryKey = `${entry.source}:${entry.id}`;
              const isNext = entryKey === nextPendingKey;
              const dotCls = isTodo
                ? "bg-cozy-sky"
                : DOT_COLOR_CLASS[entry.color];
              return (
                <li
                  key={entryKey}
                  className="group relative flex items-start justify-between gap-1.5"
                >
                  <span
                    className={`absolute -left-[18.5px] top-1.5 w-2.5 h-2.5 rounded-full border-2 border-cozy-paper ${dotCls} ${isNext ? "ring-2 ring-cozy-peach/45" : ""}`}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      if (isTodo) {
                        toggleTodo(entry.id);
                        recordInteraction("今日日程：切换关联待办状态");
                      } else {
                        toggleScheduleItem(entry.id);
                        recordInteraction("今日日程：切换日程完成状态");
                      }
                    }}
                    className={`flex-1 min-w-0 text-left flex flex-col gap-0.5 rounded-lg px-2 py-1 transition-colors ${isNext ? "bg-cozy-sakura/25 border border-cozy-peach/40" : "hover:bg-cozy-beige/55 border border-transparent"}`}
                  >
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <span className="font-display font-semibold text-cozy-cocoa">
                        {entry.time}
                        {entry.source === "schedule" && entry.endTime
                          ? ` - ${entry.endTime}`
                          : ""}
                      </span>
                      {isTodo && (
                        <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-cozy-sky/15 border border-cozy-sky/35 text-[9px] text-cozy-sky">
                          {entry.reminderEnabled && (
                            <Bell className="w-2.5 h-2.5" />
                          )}
                          待办
                        </span>
                      )}
                      {isTodo && entry.tag && (
                        <span className="text-[9px] text-cozy-latte">
                          #{entry.tag}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                          entry.done
                            ? "bg-cozy-peach border-cozy-peach text-cozy-paper"
                            : "bg-cozy-paper border-cozy-border"
                        }`}
                      >
                        {entry.done && (
                          <Check className="w-2.5 h-2.5" strokeWidth={3} />
                        )}
                      </span>
                      <span
                        className={`text-xs truncate ${
                          entry.done
                            ? "line-through text-cozy-latte/80"
                            : "text-cozy-cocoa font-medium"
                        }`}
                        title={entry.title}
                      >
                        {entry.title}
                      </span>
                    </div>
                  </button>

                  {!isTodo && (
                    <button
                      type="button"
                      aria-label={`删除日程 ${entry.title}`}
                      onClick={() => {
                        deleteScheduleItem(entry.id);
                        recordInteraction("今日日程：删除日程");
                      }}
                      className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 mt-1 w-5 h-5 rounded-md hover:bg-cozy-coral/15 text-cozy-latte hover:text-cozy-coral flex items-center justify-center transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </JournalCard>
  );
});
