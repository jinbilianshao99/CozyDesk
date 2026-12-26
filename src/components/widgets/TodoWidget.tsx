import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ListTodo, Plus, Trash2 } from "lucide-react";
import { JournalCard } from "../JournalCard";
import { PineconeSticker } from "../HandDrawnStickers";
import { useDesktopStore } from "../../stores/desktopStore";
import { useJournalStore, type TodoItem, type TodoTab } from "../../stores/journalStore";

const TodoQuickInput = memo(function TodoQuickInput({
  activeTab,
  onAdd,
}: {
  activeTab: TodoTab;
  onAdd: (text: string) => void;
}) {
  const [inputText, setInputText] = useState("");

  const handleAdd = () => {
    const trimmed = inputText.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setInputText("");
  };

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      <input
        type="text"
        maxLength={60}
        value={inputText}
        onChange={(e) => setInputText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleAdd();
        }}
        placeholder={
          activeTab === "today"
            ? "输入今日待办，回车添加..."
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
  );
});

const ROW_HEIGHT = 34; // Matches the ruled paper in globals.css.
const OVERSCAN = 6;
const WINDOW_THRESHOLD = 100;
const rowClass = "group flex items-center justify-between gap-2";

const TodoActions = memo(function TodoActions({ item }: { item: TodoItem }) {
  const toggleTodo = useJournalStore((state) => state.toggleTodo);
  const deleteTodo = useJournalStore((state) => state.deleteTodo);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  return (
    <>
      <button
        type="button"
        aria-pressed={item.done}
        onClick={() => {
          toggleTodo(item.id);
          recordInteraction("待办清单：切换完成状态");
        }}
        className="flex items-center gap-2 min-w-0 flex-1 text-left"
      >
        <span
          className={`w-[18px] h-[18px] rounded-[6px] border-[1.5px] flex items-center justify-center shrink-0 transition-all ${
            item.done
              ? "bg-cozy-peach border-cozy-peach text-cozy-paper"
              : "bg-cozy-paper border-cozy-border group-hover:border-cozy-peach"
          }`}
        >
          {item.done && (
            <Check className="w-3 h-3" strokeWidth={3} />
          )}
        </span>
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
      </button>

      <button
        type="button"
        onClick={() => {
          deleteTodo(item.id);
          recordInteraction("待办清单：删除事项");
        }}
        aria-label={`删除 ${item.text}`}
        className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 w-5 h-5 rounded-md hover:bg-cozy-coral/15 text-cozy-latte hover:text-cozy-coral flex items-center justify-center transition-opacity shrink-0"
      >
        <Trash2 className="w-3 h-3" />
      </button>
    </>
  );
});

function TodoList({ todos, tab }: { todos: TodoItem[]; tab: TodoTab }) {
  const viewport = useRef<HTMLDivElement>(null);
  const windowed = todos.length > WINDOW_THRESHOLD;
  const [range, setRange] = useState({ start: 0, end: 0 });

  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || !windowed) return;
    const measure = () => {
      const start = Math.max(0, Math.floor(el.scrollTop / ROW_HEIGHT) - OVERSCAN);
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

  return (
    <div ref={viewport} className="flex-1 min-h-0 overflow-y-auto rounded-xl bg-cozy-paper/65 border border-cozy-border/75 px-2.5 cozy-stationery-lines">
      {todos.length === 0 ? (
        <div className="h-[102px] flex items-center justify-center text-xs text-cozy-latte">
          {tab === "today" ? "今日待办清空啦，享受温暖时光" : "暂无长期清单事项"}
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
              <TodoActions item={item} />
            </li>
          ))}
        </ul>
      ) : (
        <ul>
          <AnimatePresence initial={false}>
            {todos.map((item) => (
              <motion.li
                key={item.id}
                layout="position"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ type: "spring", stiffness: 360, damping: 28 }}
                className={rowClass}
                style={{ height: ROW_HEIGHT }}
              >
                <TodoActions item={item} />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </div>
  );
}

export const TodoWidget = memo(function TodoWidget() {
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);
  const todos = useJournalStore((state) => state.todos);
  const addTodo = useJournalStore((state) => state.addTodo);

  const [activeTab, setActiveTab] = useState<TodoTab>("today");

  const { counts, visibleTodos, completedCount } = useMemo(() => {
    const counts = { today: 0, longterm: 0 };
    const visibleTodos: TodoItem[] = [];
    for (const item of todos) {
      if (!item.done) counts[item.category]++;
      if (item.category === activeTab) visibleTodos.push(item);
    }
    // Imported lists need not be ordered by creation date.
    visibleTodos.sort((a, b) => Number(a.done) - Number(b.done) || b.createdAt - a.createdAt);
    return { counts, visibleTodos, completedCount: visibleTodos.length - counts[activeTab] };
  }, [todos, activeTab]);

  const handleAdd = useCallback(
    (text: string) => {
      addTodo(text, activeTab);
      recordInteraction("待办清单：新增事项");
    },
    [addTodo, activeTab, recordInteraction],
  );

  return (
    <JournalCard
      title="待办清单"
      icon={ListTodo}
      accent="coral"
      layoutLocked={layoutLocked}
      delay={0.06}
      cornerSticker={<PineconeSticker className="w-10 h-10 rotate-[6deg]" />}
      bodyClassName="p-3 gap-2"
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
        </div>
      }
    >
      {/* Top Quick Input */}
      <TodoQuickInput activeTab={activeTab} onAdd={handleAdd} />

      <TodoList key={activeTab} todos={visibleTodos} tab={activeTab} />

      <div className="text-[10px] text-cozy-latte/90 px-0.5 shrink-0 flex items-center justify-between">
        <span>已完成项会自动沉底</span>
        <span>
          共 {visibleTodos.length} 条 · 已完成 {completedCount} 条
        </span>
      </div>
    </JournalCard>
  );
});
