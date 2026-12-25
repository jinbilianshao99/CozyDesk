import { memo, useCallback, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ListTodo, Plus, Trash2 } from "lucide-react";
import { JournalCard } from "../JournalCard";
import { PineconeSticker } from "../HandDrawnStickers";
import { useDesktopStore } from "../../stores/desktopStore";
import { useJournalStore, type TodoTab } from "../../stores/journalStore";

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

export const TodoWidget = memo(function TodoWidget() {
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);
  const todos = useJournalStore((state) => state.todos);
  const addTodo = useJournalStore((state) => state.addTodo);
  const toggleTodo = useJournalStore((state) => state.toggleTodo);
  const deleteTodo = useJournalStore((state) => state.deleteTodo);

  const [activeTab, setActiveTab] = useState<TodoTab>("today");

  const counts = useMemo(
    () => ({
      today: todos.filter((t) => t.category === "today" && !t.done).length,
      longterm: todos.filter((t) => t.category === "longterm" && !t.done).length,
    }),
    [todos],
  );

  // Keep unchecked items at top (newest first), sink checked items to bottom.
  const { visibleTodos, completedCount } = useMemo(() => {
    const filtered = todos.filter((t) => t.category === activeTab);
    let done = 0;
    for (const item of filtered) {
      if (item.done) done += 1;
    }
    const sorted = filtered.sort((a, b) => {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return b.createdAt - a.createdAt;
    });
    return { visibleTodos: sorted, completedCount: done };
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

      {/* Stationery Horizontal Ruled Paper List */}
      <div className="flex-1 min-h-0 overflow-y-auto rounded-xl bg-cozy-paper/65 border border-cozy-border/75 px-2.5 cozy-stationery-lines">
        {visibleTodos.length === 0 ? (
          <div className="h-[102px] flex items-center justify-center text-xs text-cozy-latte">
            {activeTab === "today"
              ? "今日待办清空啦，享受温暖时光"
              : "暂无长期清单事项"}
          </div>
        ) : (
          <ul>
            <AnimatePresence initial={false}>
              {visibleTodos.map((item) => (
                <motion.li
                  key={item.id}
                  layout="position"
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 12 }}
                  transition={{ type: "spring", stiffness: 360, damping: 28 }}
                  className="group h-[34px] flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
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
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>

      <div className="text-[10px] text-cozy-latte/90 px-0.5 shrink-0 flex items-center justify-between">
        <span>已完成项会自动沉底</span>
        <span>
          共 {visibleTodos.length} 条 · 已完成 {completedCount} 条
        </span>
      </div>
    </JournalCard>
  );
});
