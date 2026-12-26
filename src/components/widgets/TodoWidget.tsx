import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  CalendarClock,
  Check,
  GripVertical,
  History,
  ListTodo,
  Plus,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { JournalCard } from "../JournalCard";
import { PineconeSticker } from "../HandDrawnStickers";
import { useLocalDay } from "../../lib/localDay";
import {
  formatLocalDateKey,
  parseSmartTodo,
  type ParsedSmartTodo,
} from "../../lib/smartTodoParser";
import {
  PRIORITY_META,
  REPEAT_LABELS,
  formatDueBadge,
  formatRepeatBadge,
  isTodoOverdue,
} from "../../lib/smartTodoUtils";
import { useDesktopStore } from "../../stores/desktopStore";
import {
  useJournalStore,
  type TodoInputExtras,
  type TodoItem,
  type TodoPriority,
  type TodoRepeatRule,
  type TodoTab,
} from "../../stores/journalStore";

type TodoViewTab = TodoTab | "history";

const TodoQuickInput = memo(function TodoQuickInput({
  activeTab,
  today,
  onAdd,
}: {
  activeTab: TodoTab;
  today: Date;
  onAdd: (text: string, extras?: TodoInputExtras) => void;
}) {
  const [inputText, setInputText] = useState("");
  const todayKey = useMemo(() => formatLocalDateKey(today), [today]);

  const parsed: ParsedSmartTodo | null = useMemo(() => {
    const trimmed = inputText.trim();
    if (!trimmed) return null;
    const res = parseSmartTodo(trimmed, today);
    return res.matched ? res : null;
  }, [inputText, today]);

  const handleAdd = () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;
    const res = parseSmartTodo(trimmed, today);
    if (res.matched) {
      onAdd(res.text, {
        dueDate: res.dueDate,
        dueTime: res.dueTime,
        remindAt: res.remindAt,
        reminderEnabled: res.reminderEnabled,
        repeat: res.repeat,
        repeatMonthDay: res.repeatMonthDay,
        repeatWeekday: res.repeatWeekday,
        priority: res.priority,
        tag: res.tag,
      });
    } else {
      onAdd(trimmed);
    }
    setInputText("");
  };

  const duePreview = parsed
    ? formatDueBadge(parsed.dueDate, parsed.dueTime, todayKey)
    : null;
  const repeatPreview = parsed
    ? formatRepeatBadge(parsed.repeat, parsed.repeatWeekday)
    : null;

  return (
    <div className="flex flex-col gap-1 shrink-0">
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          maxLength={80}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleAdd();
          }}
          placeholder={
            activeTab === "today"
              ? "输入今日待办，如：明天下午3点提醒我交报告 #工作"
              : "输入长期清单，回车添加..."
          }
          className="flex-1 min-w-0 rounded-xl bg-cozy-beige/55 border border-cozy-border px-2.5 py-1.5 text-xs text-cozy-cocoa placeholder:text-cozy-latte/85 focus:outline-none focus:border-cozy-peach select-text"
        />
        <button
          type="button"
          onClick={handleAdd}
          aria-label="添加待办"
          className="w-7 h-7 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper flex items-center justify-center shadow-journal-sm transition-colors shrink-0"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {parsed && (
        <div
          aria-label="自然语言解析预览"
          className="flex flex-wrap items-center gap-1 px-2 py-1 rounded-lg bg-cozy-sakura/35 border border-cozy-peach/45 text-[10px] text-cozy-cocoa"
        >
          <Sparkles className="w-2.5 h-2.5 text-cozy-coral shrink-0" />
          <span className="font-semibold truncate max-w-[140px]">
            {parsed.text}
          </span>
          {duePreview && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cozy-paper border border-cozy-border">
              <CalendarClock className="w-2.5 h-2.5 text-cozy-sky" />
              {duePreview.label}
            </span>
          )}
          {parsed.reminderEnabled && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cozy-star/35 border border-cozy-star-stroke/45">
              <Bell className="w-2.5 h-2.5 text-cozy-star-stroke" />
              提醒
            </span>
          )}
          {repeatPreview && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cozy-mint border border-cozy-mint-border">
              <Repeat className="w-2.5 h-2.5 text-cozy-sage" />
              {repeatPreview}
            </span>
          )}
          {parsed.priority !== "normal" && (
            <span
              className={`px-1.5 py-0.5 rounded border font-semibold ${PRIORITY_META[parsed.priority].badgeClass}`}
            >
              {PRIORITY_META[parsed.priority].label}
            </span>
          )}
          {parsed.tag && (
            <span className="px-1.5 py-0.5 rounded bg-cozy-paper border border-cozy-border text-cozy-latte">
              #{parsed.tag}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

const ROW_HEIGHT = 34; // Matches the ruled paper in globals.css.
const OVERSCAN = 6;
const WINDOW_THRESHOLD = 100;
const rowClass = "group flex items-center justify-between gap-1.5";

const TodoDetailEditor = memo(function TodoDetailEditor({
  item,
  customTags,
  onClose,
}: {
  item: TodoItem;
  customTags: string[];
  onClose: () => void;
}) {
  const updateTodo = useJournalStore((state) => state.updateTodo);
  const addSubtask = useJournalStore((state) => state.addSubtask);
  const toggleSubtask = useJournalStore((state) => state.toggleSubtask);
  const deleteSubtask = useJournalStore((state) => state.deleteSubtask);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const [title, setTitle] = useState(item.text);
  const [subtaskDraft, setSubtaskDraft] = useState("");

  useEffect(() => {
    setTitle(item.text);
  }, [item.text]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const handleSaveTitle = () => {
    const trimmed = title.trim();
    if (trimmed && trimmed !== item.text) {
      updateTodo(item.id, { text: trimmed });
      recordInteraction("待办清单：修改任务标题");
    }
  };

  const handleAddSubtask = () => {
    const trimmed = subtaskDraft.trim();
    if (!trimmed) return;
    addSubtask(item.id, trimmed);
    setSubtaskDraft("");
    recordInteraction("待办清单：新增子任务");
  };

  const priority = item.priority ?? "normal";
  const repeat = item.repeat ?? "none";

  return (
    <div
      role="dialog"
      aria-label={`编辑待办 ${item.text}`}
      className="absolute inset-2 z-20 rounded-2xl cozy-opaque-popover border-[1.5px] border-cozy-peach/65 shadow-journal p-3 flex flex-col gap-2 overflow-y-auto text-[11px] text-cozy-cocoa"
    >
      <div className="flex items-center justify-between gap-2 shrink-0">
        <span className="font-display text-xs font-semibold inline-flex items-center gap-1">
          <SlidersHorizontal className="w-3.5 h-3.5 text-cozy-peach" />
          任务详情与子任务
        </span>
        <button
          type="button"
          aria-label="关闭任务详情"
          onClick={onClose}
          className="w-5 h-5 rounded-full hover:bg-cozy-beige flex items-center justify-center text-cozy-latte"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <input
        type="text"
        maxLength={80}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onBlur={handleSaveTitle}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleSaveTitle();
        }}
        aria-label="任务标题"
        className="w-full rounded-lg bg-cozy-beige/55 border border-cozy-border px-2.5 py-1 text-xs font-medium text-cozy-cocoa focus:outline-none focus:border-cozy-peach select-text"
      />

      {/* Priority + Category */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <span className="text-[10px] text-cozy-latte">优先级</span>
          {(["normal", "important", "urgent"] as TodoPriority[]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => updateTodo(item.id, { priority: p })}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-medium transition-colors ${
                priority === p
                  ? PRIORITY_META[p].badgeClass
                  : "bg-cozy-paper border-cozy-border text-cozy-latte"
              }`}
            >
              {PRIORITY_META[p].label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {(
            [
              { id: "today", label: "今日" },
              { id: "longterm", label: "长期" },
            ] as const
          ).map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => updateTodo(item.id, { category: c.id })}
              className={`px-2 py-0.5 rounded-md border text-[10px] ${
                item.category === c.id
                  ? "bg-cozy-sakura/70 border-cozy-peach text-cozy-cocoa font-semibold"
                  : "bg-cozy-paper border-cozy-border text-cozy-latte"
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Due date + time + reminder */}
      <div className="grid grid-cols-2 gap-1.5">
        <label className="flex flex-col gap-0.5 text-[10px] text-cozy-latte">
          截止日期
          <input
            type="date"
            value={item.dueDate ?? ""}
            onChange={(e) =>
              updateTodo(item.id, { dueDate: e.target.value || null })
            }
            className="rounded-lg bg-cozy-paper border border-cozy-border px-2 py-1 text-[11px] text-cozy-cocoa focus:outline-none focus:border-cozy-peach"
          />
        </label>
        <label className="flex flex-col gap-0.5 text-[10px] text-cozy-latte">
          提醒时间
          <div className="flex items-center gap-1">
            <input
              type="time"
              value={item.remindAt ?? item.dueTime ?? ""}
              onChange={(e) => {
                const val = e.target.value || null;
                updateTodo(item.id, {
                  dueTime: val,
                  remindAt: val,
                  reminderEnabled: Boolean(val),
                });
              }}
              className="flex-1 min-w-0 rounded-lg bg-cozy-paper border border-cozy-border px-2 py-1 text-[11px] text-cozy-cocoa focus:outline-none focus:border-cozy-peach"
            />
            <button
              type="button"
              title={item.reminderEnabled ? "关闭定时提醒" : "开启定时提醒"}
              onClick={() =>
                updateTodo(item.id, { reminderEnabled: !item.reminderEnabled })
              }
              className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${
                item.reminderEnabled
                  ? "bg-cozy-star/40 border-cozy-star-stroke text-cozy-cocoa"
                  : "bg-cozy-paper border-cozy-border text-cozy-latte"
              }`}
            >
              <Bell className="w-3 h-3" />
            </button>
          </div>
        </label>
      </div>

      {/* Repeat rule */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-cozy-latte mr-0.5">重复</span>
        {(
          ["none", "daily", "weekdays", "weekly", "monthly"] as TodoRepeatRule[]
        ).map((rule) => (
          <button
            key={rule}
            type="button"
            onClick={() => updateTodo(item.id, { repeat: rule })}
            className={`px-1.5 py-0.5 rounded-md border text-[10px] ${
              repeat === rule
                ? "bg-cozy-mint border-cozy-mint-border text-cozy-cocoa font-semibold"
                : "bg-cozy-paper border-cozy-border text-cozy-latte"
            }`}
          >
            {REPEAT_LABELS[rule]}
          </button>
        ))}
      </div>

      {/* Custom tag */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[10px] text-cozy-latte mr-0.5">分类</span>
        <button
          type="button"
          onClick={() => updateTodo(item.id, { tag: null })}
          className={`px-1.5 py-0.5 rounded-md border text-[10px] ${
            !item.tag
              ? "bg-cozy-sakura/70 border-cozy-peach text-cozy-cocoa font-semibold"
              : "bg-cozy-paper border-cozy-border text-cozy-latte"
          }`}
        >
          无
        </button>
        {customTags.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => updateTodo(item.id, { tag })}
            className={`px-1.5 py-0.5 rounded-md border text-[10px] ${
              item.tag === tag
                ? "bg-cozy-sakura/70 border-cozy-peach text-cozy-cocoa font-semibold"
                : "bg-cozy-paper border-cozy-border text-cozy-latte"
            }`}
          >
            #{tag}
          </button>
        ))}
      </div>

      {/* Subtasks */}
      <div className="border-t border-cozy-border/70 pt-2 space-y-1.5">
        <div className="text-[10px] font-semibold text-cozy-latte">
          子任务（{(item.subtasks ?? []).filter((s) => s.done).length}/
          {(item.subtasks ?? []).length}）
        </div>
        {(item.subtasks ?? []).length > 0 && (
          <ul className="space-y-1">
            {(item.subtasks ?? []).map((sub) => (
              <li
                key={sub.id}
                className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-cozy-beige/45 border border-cozy-border/60"
              >
                <button
                  type="button"
                  onClick={() => toggleSubtask(item.id, sub.id)}
                  className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                >
                  <span
                    className={`w-3.5 h-3.5 rounded border flex items-center justify-center shrink-0 ${
                      sub.done
                        ? "bg-cozy-peach border-cozy-peach text-cozy-paper"
                        : "bg-cozy-paper border-cozy-border"
                    }`}
                  >
                    {sub.done && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                  </span>
                  <span
                    className={`truncate text-[11px] ${
                      sub.done
                        ? "line-through text-cozy-latte/80"
                        : "text-cozy-cocoa"
                    }`}
                  >
                    {sub.text}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`删除子任务 ${sub.text}`}
                  onClick={() => deleteSubtask(item.id, sub.id)}
                  className="text-cozy-latte hover:text-cozy-coral p-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-1">
          <input
            type="text"
            maxLength={60}
            value={subtaskDraft}
            onChange={(e) => setSubtaskDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAddSubtask();
            }}
            placeholder="添加子任务，如：订机票..."
            className="flex-1 min-w-0 rounded-lg bg-cozy-paper border border-cozy-border px-2 py-1 text-[11px] text-cozy-cocoa placeholder:text-cozy-latte/80 focus:outline-none focus:border-cozy-peach select-text"
          />
          <button
            type="button"
            onClick={handleAddSubtask}
            className="px-2 py-1 rounded-lg bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[10px] font-semibold shrink-0"
          >
            添加
          </button>
        </div>
      </div>
    </div>
  );
});

const TodoActions = memo(function TodoActions({
  item,
  todayKey,
  draggableRow,
  showCompletedDate,
  onEdit,
}: {
  item: TodoItem;
  todayKey: string;
  draggableRow: boolean;
  showCompletedDate?: boolean;
  onEdit: (id: string) => void;
}) {
  const toggleTodo = useJournalStore((state) => state.toggleTodo);
  const deleteTodo = useJournalStore((state) => state.deleteTodo);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const dueBadge = formatDueBadge(item.dueDate, item.dueTime, todayKey);
  const repeatBadge = formatRepeatBadge(item.repeat, item.repeatWeekday);
  const subtasks = item.subtasks;
  const subDone = subtasks ? subtasks.filter((s) => s.done).length : 0;
  const priority = item.priority ?? "normal";

  const completedLabel = useMemo(() => {
    if (!showCompletedDate) return null;
    const ts = item.completedAt ?? item.createdAt;
    const dt = new Date(ts);
    return `${dt.getMonth() + 1}/${dt.getDate()} ${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
  }, [showCompletedDate, item.completedAt, item.createdAt]);

  return (
    <>
      {draggableRow && (
        <span
          title="拖拽调整排序"
          className="opacity-0 group-hover:opacity-70 text-cozy-latte cursor-grab shrink-0 -ml-1"
        >
          <GripVertical className="w-3 h-3" />
        </span>
      )}

      <button
        type="button"
        aria-pressed={item.done}
        onClick={() => {
          toggleTodo(item.id);
          recordInteraction("待办清单：切换完成状态");
        }}
        className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
      >
        <span
          className={`w-[18px] h-[18px] rounded-[6px] border-[1.5px] flex items-center justify-center shrink-0 transition-all ${
            item.done
              ? "bg-cozy-peach border-cozy-peach text-cozy-paper"
              : "bg-cozy-paper border-cozy-border group-hover:border-cozy-peach"
          }`}
        >
          {item.done && <Check className="w-3 h-3" strokeWidth={3} />}
        </span>

        {!item.done && priority !== "normal" && (
          <span
            title={`优先级：${PRIORITY_META[priority].label}`}
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${PRIORITY_META[priority].dotClass}`}
          />
        )}

        <span
          className={`text-xs truncate transition-colors ${
            item.done
              ? "line-through text-cozy-latte/80"
              : "text-cozy-cocoa font-medium"
          }`}
          title={item.text}
        >
          {item.text}
        </span>

        {!showCompletedDate && (
          <span className="flex items-center gap-1 shrink-0 ml-auto">
            {dueBadge && (
              <span
                className={`inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] leading-none border ${
                  dueBadge.overdue && !item.done
                    ? "bg-cozy-coral/15 border-cozy-coral/40 text-cozy-coral font-semibold"
                    : "bg-cozy-beige/70 border-cozy-border text-cozy-latte"
                }`}
              >
                {item.reminderEnabled && !item.done && (
                  <Bell className="w-2.5 h-2.5 text-cozy-star-stroke" />
                )}
                {dueBadge.label}
              </span>
            )}
            {repeatBadge && !item.done && (
              <span
                title={`重复：${repeatBadge}`}
                className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[9px] leading-none bg-cozy-mint border border-cozy-mint-border text-cozy-cocoa"
              >
                <Repeat className="w-2.5 h-2.5 text-cozy-sage" />
                {repeatBadge}
              </span>
            )}
            {item.tag && (
              <span className="px-1 py-0.5 rounded text-[9px] leading-none bg-cozy-sakura/55 border border-cozy-peach/35 text-cozy-cocoa">
                #{item.tag}
              </span>
            )}
            {subtasks && subtasks.length > 0 && (
              <span className="px-1 py-0.5 rounded text-[9px] leading-none bg-cozy-paper border border-cozy-border text-cozy-latte">
                {subDone}/{subtasks.length}
              </span>
            )}
          </span>
        )}

        {completedLabel && (
          <span className="ml-auto text-[9px] text-cozy-latte shrink-0">
            {completedLabel}
          </span>
        )}
      </button>

      <div className="flex items-center gap-0.5 shrink-0">
        {!showCompletedDate && (
          <button
            type="button"
            onClick={() => onEdit(item.id)}
            aria-label={`编辑 ${item.text}`}
            title="设置截止时间、提醒、重复与子任务"
            className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 w-5 h-5 rounded-md hover:bg-cozy-sakura/55 text-cozy-latte hover:text-cozy-cocoa flex items-center justify-center transition-opacity"
          >
            <SlidersHorizontal className="w-3 h-3" />
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            deleteTodo(item.id);
            recordInteraction("待办清单：删除事项");
          }}
          aria-label={`删除 ${item.text}`}
          className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 w-5 h-5 rounded-md hover:bg-cozy-coral/15 text-cozy-latte hover:text-cozy-coral flex items-center justify-center transition-opacity"
        >
          <Trash2 className="w-3 h-3" />
        </button>
      </div>
    </>
  );
});

function TodoList({
  todos,
  tab,
  todayKey,
  onEdit,
  onReorder,
}: {
  todos: TodoItem[];
  tab: TodoViewTab;
  todayKey: string;
  onEdit: (id: string) => void;
  onReorder: (dragId: string, targetId: string) => void;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const windowed = todos.length > WINDOW_THRESHOLD;
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || !windowed) return;
    const measure = () => {
      const start = Math.max(
        0,
        Math.floor(el.scrollTop / ROW_HEIGHT) - OVERSCAN,
      );
      const end = Math.min(
        todos.length,
        Math.ceil((el.scrollTop + el.clientHeight) / ROW_HEIGHT) + OVERSCAN,
      );
      setRange((prev) =>
        prev.start === start && prev.end === end ? prev : { start, end },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [windowed, todos.length]);

  const canDrag = !windowed && tab !== "history";

  return (
    <div
      ref={viewport}
      className="flex-1 min-h-0 overflow-y-auto rounded-xl bg-cozy-paper/65 border border-cozy-border/75 px-2.5 cozy-stationery-lines"
    >
      {todos.length === 0 ? (
        <div className="h-[102px] flex items-center justify-center text-xs text-cozy-latte">
          {tab === "today"
            ? "今日待办清空啦，享受温暖时光"
            : tab === "longterm"
              ? "暂无长期清单事项"
              : "还没有已完成的任务记录"}
        </div>
      ) : windowed ? (
        <ul
          style={{
            height: todos.length * ROW_HEIGHT,
            paddingTop: range.start * ROW_HEIGHT,
            overflowAnchor: "none",
          }}
        >
          {todos.slice(range.start, range.end).map((item, index) => (
            <li
              key={item.id}
              className={rowClass}
              style={{ height: ROW_HEIGHT }}
              aria-posinset={range.start + index + 1}
              aria-setsize={todos.length}
            >
              <TodoActions
                item={item}
                todayKey={todayKey}
                draggableRow={false}
                showCompletedDate={tab === "history"}
                onEdit={onEdit}
              />
            </li>
          ))}
        </ul>
      ) : (
        <ul>
          <AnimatePresence initial={false}>
            {todos.map((item) => {
              const rowDraggable = canDrag && !item.done;
              return (
                <motion.li
                  key={item.id}
                  layout="position"
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ type: "spring", stiffness: 360, damping: 28 }}
                  draggable={rowDraggable}
                  onDragStart={() => {
                    if (rowDraggable) setDraggingId(item.id);
                  }}
                  onDragOver={(e) => {
                    if (!rowDraggable || !draggingId || draggingId === item.id)
                      return;
                    e.preventDefault();
                    setDragOverId(item.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverId === item.id) setDragOverId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggingId && rowDraggable && draggingId !== item.id) {
                      onReorder(draggingId, item.id);
                    }
                    setDraggingId(null);
                    setDragOverId(null);
                  }}
                  onDragEnd={() => {
                    setDraggingId(null);
                    setDragOverId(null);
                  }}
                  className={`${rowClass} ${
                    dragOverId === item.id
                      ? "bg-cozy-sakura/35 rounded-md"
                      : ""
                  }`}
                  style={{ height: ROW_HEIGHT }}
                >
                  <TodoActions
                    item={item}
                    todayKey={todayKey}
                    draggableRow={rowDraggable}
                    showCompletedDate={tab === "history"}
                    onEdit={onEdit}
                  />
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

export const TodoWidget = memo(function TodoWidget() {
  const today = useLocalDay();
  const todayKey = useMemo(() => formatLocalDateKey(today), [today]);

  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);
  const todos = useJournalStore((state) => state.todos);
  const todoSettings = useJournalStore((state) => state.todoSettings);
  const addTodo = useJournalStore((state) => state.addTodo);
  const reorderTodos = useJournalStore((state) => state.reorderTodos);
  const postponeOverdueTodos = useJournalStore(
    (state) => state.postponeOverdueTodos,
  );
  const updateTodoSettings = useJournalStore(
    (state) => state.updateTodoSettings,
  );
  const addCustomTag = useJournalStore((state) => state.addCustomTag);

  const [activeTab, setActiveTab] = useState<TodoViewTab>("today");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [addingTag, setAddingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState("");

  const editingItem = useMemo(
    () => (editingId ? todos.find((t) => t.id === editingId) ?? null : null),
    [editingId, todos],
  );

  const { counts, visibleTodos, completedCount, overdueCount, historyCount } =
    useMemo(() => {
      const counts = { today: 0, longterm: 0 };
      let overdueCount = 0;
      let historyCount = 0;
      const visibleTodos: TodoItem[] = [];

      for (const item of todos) {
        if (!item.done) {
          counts[item.category]++;
          if (isTodoOverdue(item, todayKey)) overdueCount++;
        } else {
          historyCount++;
        }

        if (activeTab === "history") {
          if (item.done && (!selectedTag || item.tag === selectedTag)) {
            visibleTodos.push(item);
          }
        } else if (
          item.category === activeTab &&
          (!selectedTag || item.tag === selectedTag)
        ) {
          visibleTodos.push(item);
        }
      }

      if (activeTab === "history") {
        visibleTodos.sort(
          (a, b) =>
            (b.completedAt ?? b.createdAt) - (a.completedAt ?? a.createdAt),
        );
      } else {
        visibleTodos.sort((a, b) => {
          const doneDiff = Number(a.done) - Number(b.done);
          if (doneDiff !== 0) return doneDiff;
          if (!a.done && !b.done) {
            const aHasOrder = typeof a.sortOrder === "number";
            const bHasOrder = typeof b.sortOrder === "number";
            if (aHasOrder && bHasOrder && a.sortOrder !== b.sortOrder) {
              return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
            }
            const prioDiff =
              PRIORITY_META[a.priority ?? "normal"].rank -
              PRIORITY_META[b.priority ?? "normal"].rank;
            if (prioDiff !== 0) return prioDiff;
          }
          return b.createdAt - a.createdAt;
        });
      }

      const completedInView =
        activeTab === "history"
          ? visibleTodos.length
          : visibleTodos.filter((t) => t.done).length;

      return {
        counts,
        visibleTodos,
        completedCount: completedInView,
        overdueCount,
        historyCount,
      };
    }, [todos, activeTab, selectedTag, todayKey]);

  const handleAdd = useCallback(
    (text: string, extras?: TodoInputExtras) => {
      const targetTab: TodoTab = activeTab === "longterm" ? "longterm" : "today";
      const mergedExtras: TodoInputExtras | undefined =
        extras || selectedTag
          ? { ...extras, tag: extras?.tag ?? selectedTag }
          : undefined;
      addTodo(text, targetTab, mergedExtras);
      recordInteraction("待办清单：新增事项");
    },
    [addTodo, activeTab, selectedTag, recordInteraction],
  );

  const handleReorder = useCallback(
    (dragId: string, targetId: string) => {
      const activeIds = visibleTodos
        .filter((t) => !t.done)
        .map((t) => t.id);
      reorderTodos(dragId, targetId, activeIds);
      recordInteraction("待办清单：调整排序");
    },
    [visibleTodos, reorderTodos, recordInteraction],
  );

  const handleSaveTag = () => {
    const trimmed = tagDraft.trim();
    if (trimmed) {
      addCustomTag(trimmed);
      setSelectedTag(trimmed);
    }
    setTagDraft("");
    setAddingTag(false);
  };

  return (
    <JournalCard
      title="待办清单"
      icon={ListTodo}
      accent="coral"
      layoutLocked={layoutLocked}
      delay={0.06}
      cornerSticker={<PineconeSticker className="w-10 h-10 rotate-[6deg]" />}
      bodyClassName="p-3 gap-1.5 relative"
      headerRight={
        <div className="flex items-center rounded-lg bg-cozy-paper/90 border border-cozy-border p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setActiveTab("today")}
            className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
              activeTab === "today"
                ? "bg-cozy-peach text-cozy-paper shadow-sm"
                : "text-cozy-latte hover:text-cozy-cocoa"
            }`}
          >
            今日 {counts.today > 0 ? `(${counts.today})` : ""}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("longterm")}
            className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
              activeTab === "longterm"
                ? "bg-cozy-peach text-cozy-paper shadow-sm"
                : "text-cozy-latte hover:text-cozy-cocoa"
            }`}
          >
            长期 {counts.longterm > 0 ? `(${counts.longterm})` : ""}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            title={`查看已完成记录（${historyCount} 条）`}
            className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-medium transition-colors ${
              activeTab === "history"
                ? "bg-cozy-peach text-cozy-paper shadow-sm"
                : "text-cozy-latte hover:text-cozy-cocoa"
            }`}
          >
            <History className="w-3 h-3" />
            记录
          </button>
        </div>
      }
    >
      {/* Top Quick Input (hidden on History tab) */}
      {activeTab !== "history" && (
        <TodoQuickInput
          activeTab={activeTab}
          today={today}
          onAdd={handleAdd}
        />
      )}

      {/* Overdue reminder banner */}
      {overdueCount > 0 && activeTab !== "history" && (
        <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-cozy-coral/12 border border-cozy-coral/35 text-[10px] text-cozy-coral shrink-0">
          <span className="font-medium truncate">
            还有 {overdueCount} 件逾期事项未完成
          </span>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                const moved = postponeOverdueTodos(todayKey);
                if (moved > 0) {
                  recordInteraction(`待办清单：顺延 ${moved} 项逾期事项`);
                }
              }}
              className="px-1.5 py-0.5 rounded bg-cozy-coral text-cozy-paper font-semibold hover:opacity-90"
            >
              顺延到今天
            </button>
          </div>
        </div>
      )}

      {/* Custom tag filter bar */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5 shrink-0 text-[10px]">
        <Tag className="w-2.5 h-2.5 text-cozy-latte shrink-0" />
        <button
          type="button"
          onClick={() => setSelectedTag(null)}
          className={`px-1.5 py-0.5 rounded-md border shrink-0 transition-colors ${
            selectedTag === null
              ? "bg-cozy-sakura/70 border-cozy-peach text-cozy-cocoa font-semibold"
              : "bg-cozy-paper/80 border-cozy-border text-cozy-latte hover:text-cozy-cocoa"
          }`}
        >
          全部
        </button>
        {todoSettings.customTags.map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() =>
              setSelectedTag((prev) => (prev === tag ? null : tag))
            }
            className={`px-1.5 py-0.5 rounded-md border shrink-0 transition-colors ${
              selectedTag === tag
                ? "bg-cozy-sakura/70 border-cozy-peach text-cozy-cocoa font-semibold"
                : "bg-cozy-paper/80 border-cozy-border text-cozy-latte hover:text-cozy-cocoa"
            }`}
          >
            {tag}
          </button>
        ))}
        {addingTag ? (
          <input
            type="text"
            autoFocus
            maxLength={10}
            value={tagDraft}
            onChange={(e) => setTagDraft(e.target.value)}
            onBlur={handleSaveTag}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSaveTag();
              if (e.key === "Escape") {
                setTagDraft("");
                setAddingTag(false);
              }
            }}
            placeholder="新分类"
            className="w-14 rounded-md bg-cozy-paper border border-cozy-peach px-1.5 py-0.5 text-[10px] text-cozy-cocoa focus:outline-none select-text shrink-0"
          />
        ) : (
          <button
            type="button"
            title="新建自定义分类"
            aria-label="新建自定义分类"
            onClick={() => setAddingTag(true)}
            className="px-1.5 py-0.5 rounded-md border border-dashed border-cozy-border text-cozy-latte hover:text-cozy-cocoa hover:border-cozy-peach shrink-0"
          >
            +
          </button>
        )}
      </div>

      <TodoList
        key={`${activeTab}:${selectedTag ?? ""}`}
        todos={visibleTodos}
        tab={activeTab}
        todayKey={todayKey}
        onEdit={setEditingId}
        onReorder={handleReorder}
      />

      <div className="text-[10px] text-cozy-latte/90 px-0.5 shrink-0 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() =>
            updateTodoSettings({ autoPostpone: !todoSettings.autoPostpone })
          }
          title="开启后，每天自动把未完成的逾期事项顺延到今天"
          className={`inline-flex items-center gap-1 transition-colors ${
            todoSettings.autoPostpone
              ? "text-cozy-cocoa font-medium"
              : "text-cozy-latte/90 hover:text-cozy-cocoa"
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              todoSettings.autoPostpone ? "bg-cozy-peach" : "bg-cozy-border"
            }`}
          />
          自动顺延{todoSettings.autoPostpone ? "已开" : ""}
        </button>
        <span>
          共 {visibleTodos.length} 条 · 已完成 {completedCount} 条
        </span>
      </div>

      {editingItem && (
        <TodoDetailEditor
          key={editingItem.id}
          item={editingItem}
          customTags={todoSettings.customTags}
          onClose={() => setEditingId(null)}
        />
      )}
    </JournalCard>
  );
});
