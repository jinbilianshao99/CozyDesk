import { memo, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bell,
  CalendarClock,
  ListTodo,
  NotebookPen,
  Repeat,
  Sparkles,
  X,
} from "lucide-react";
import { useLocalDay } from "../lib/localDay";
import { formatLocalDateKey, parseSmartTodo } from "../lib/smartTodoParser";
import {
  PRIORITY_META,
  formatDueBadge,
  formatRepeatBadge,
} from "../lib/smartTodoUtils";
import { useDesktopStore } from "../stores/desktopStore";
import {
  useJournalStore,
  type MemoPaperTheme,
  type TodoPriority,
  type TodoTab,
} from "../stores/journalStore";

export const QuickCaptureModal = memo(function QuickCaptureModal() {
  const open = useDesktopStore((state) => state.quickCaptureOpen);
  const tab = useDesktopStore((state) => state.quickCaptureTab);
  const setQuickCapture = useDesktopStore((state) => state.setQuickCapture);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const today = useLocalDay();
  const todayKey = useMemo(() => formatLocalDateKey(today), [today]);

  const addTodo = useJournalStore((state) => state.addTodo);
  const addMemo = useJournalStore((state) => state.addMemo);
  const updateMemo = useJournalStore((state) => state.updateMemo);
  const customTags = useJournalStore((state) => state.todoSettings.customTags);

  const [todoCategory, setTodoCategory] = useState<TodoTab>("today");
  const [todoText, setTodoText] = useState("");
  const [todoPriority, setTodoPriority] = useState<TodoPriority>("normal");
  const [todoTag, setTodoTag] = useState<string | null>(null);
  const [memoTitle, setMemoTitle] = useState("");
  const [memoContent, setMemoContent] = useState("");
  const [memoTheme, setMemoTheme] = useState<MemoPaperTheme>("cream");

  const parsedTodo = useMemo(() => {
    const trimmed = todoText.trim();
    if (!trimmed) return null;
    const res = parseSmartTodo(trimmed, today);
    return res.matched ? res : null;
  }, [todoText, today]);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const memoRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const id = window.requestAnimationFrame(() => {
      if (tab === "todo") inputRef.current?.focus();
      else memoRef.current?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setQuickCapture(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(id);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, tab, setQuickCapture]);

  const handleSubmit = () => {
    if (tab === "todo") {
      const trimmed = todoText.trim();
      if (!trimmed) return;
      const parsed = parseSmartTodo(trimmed, today);
      const priority =
        parsed.priority !== "normal" ? parsed.priority : todoPriority;
      const tag = parsed.tag ?? todoTag;
      if (parsed.matched || priority !== "normal" || tag) {
        addTodo(parsed.text, todoCategory, {
          dueDate: parsed.dueDate,
          dueTime: parsed.dueTime,
          remindAt: parsed.remindAt,
          reminderEnabled: parsed.reminderEnabled,
          repeat: parsed.repeat,
          repeatMonthDay: parsed.repeatMonthDay,
          repeatWeekday: parsed.repeatWeekday,
          priority,
          tag,
        });
      } else {
        addTodo(trimmed, todoCategory);
      }
      setTodoText("");
      setTodoPriority("normal");
      setTodoTag(null);
      recordInteraction("快捷记录：添加待办");
      setQuickCapture(false);
      return;
    }

    const title = memoTitle.trim();
    const content = memoContent.trim();
    if (!title && !content) return;
    const id = addMemo(memoTheme);
    updateMemo(id, {
      title: title || "随手记",
      content: memoContent,
      theme: memoTheme,
    });
    setMemoTitle("");
    setMemoContent("");
    recordInteraction("快捷记录：新建便签");
    setQuickCapture(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => setQuickCapture(false)}
          className="fixed inset-0 z-[60] flex items-start justify-center pt-[16vh] p-4 bg-cozy-cocoa/25 backdrop-blur-[2px]"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="快速记录"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] rounded-[20px] bg-cozy-paper border-[1.5px] border-cozy-peach/65 shadow-journal p-4 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-xl bg-cozy-sakura/80 border border-cozy-border flex items-center justify-center">
                  <Sparkles className="w-4 h-4 text-cozy-coral" />
                </div>
                <h2 className="font-display text-sm font-semibold text-cozy-cocoa">
                  快速记录
                </h2>
              </div>

              <div className="flex items-center rounded-lg bg-cozy-beige p-0.5 border border-cozy-border text-[11px]">
                <button
                  type="button"
                  onClick={() => setQuickCapture(true, "todo")}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                    tab === "todo"
                      ? "bg-cozy-peach text-cozy-paper shadow-sm"
                      : "text-cozy-latte hover:text-cozy-cocoa"
                  }`}
                >
                  <ListTodo className="w-3 h-3" />
                  待办
                </button>
                <button
                  type="button"
                  onClick={() => setQuickCapture(true, "memo")}
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-medium transition-colors ${
                    tab === "memo"
                      ? "bg-cozy-peach text-cozy-paper shadow-sm"
                      : "text-cozy-latte hover:text-cozy-cocoa"
                  }`}
                >
                  <NotebookPen className="w-3 h-3" />
                  便签
                </button>
              </div>

              <button
                type="button"
                aria-label="关闭快速记录"
                onClick={() => setQuickCapture(false)}
                className="w-6 h-6 rounded-full hover:bg-cozy-beige flex items-center justify-center text-cozy-latte"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {tab === "todo" ? (
              <div className="flex flex-col gap-2.5">
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={80}
                  value={todoText}
                  onChange={(e) => setTodoText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleSubmit();
                  }}
                  placeholder="输入想做的事情，回车立即记录..."
                  className="w-full rounded-xl bg-cozy-beige/55 border border-cozy-border px-3 py-2 text-sm text-cozy-cocoa placeholder:text-cozy-latte/80 focus:outline-none focus:border-cozy-peach select-text"
                />
                {parsedTodo && (
                  <div className="flex flex-wrap items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cozy-sakura/35 border border-cozy-peach/45 text-[10px] text-cozy-cocoa">
                    <Sparkles className="w-3 h-3 text-cozy-coral shrink-0" />
                    <span className="font-semibold">{parsedTodo.text}</span>
                    {(() => {
                      const due = formatDueBadge(
                        parsedTodo.dueDate,
                        parsedTodo.dueTime,
                        todayKey,
                      );
                      return due ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cozy-paper border border-cozy-border">
                          <CalendarClock className="w-2.5 h-2.5 text-cozy-sky" />
                          {due.label}
                        </span>
                      ) : null;
                    })()}
                    {parsedTodo.reminderEnabled && (
                      <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cozy-star/35 border border-cozy-star-stroke/45">
                        <Bell className="w-2.5 h-2.5 text-cozy-star-stroke" />
                        定时提醒
                      </span>
                    )}
                    {(() => {
                      const rep = formatRepeatBadge(
                        parsedTodo.repeat,
                        parsedTodo.repeatWeekday,
                      );
                      return rep ? (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-cozy-mint border border-cozy-mint-border">
                          <Repeat className="w-2.5 h-2.5 text-cozy-sage" />
                          {rep}
                        </span>
                      ) : null;
                    })()}
                    {parsedTodo.tag && (
                      <span className="px-1.5 py-0.5 rounded bg-cozy-paper border border-cozy-border text-cozy-latte">
                        #{parsedTodo.tag}
                      </span>
                    )}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  {(["normal", "important", "urgent"] as TodoPriority[]).map(
                    (p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setTodoPriority(p)}
                        className={`px-2 py-0.5 rounded-md border transition-colors ${
                          todoPriority === p
                            ? PRIORITY_META[p].badgeClass
                            : "bg-cozy-paper border-cozy-border text-cozy-latte"
                        }`}
                      >
                        {PRIORITY_META[p].label}
                      </button>
                    ),
                  )}
                  <span className="text-cozy-border">|</span>
                  {customTags.slice(0, 6).map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setTodoTag((prev) => (prev === tag ? null : tag))
                      }
                      className={`px-2 py-0.5 rounded-md border transition-colors ${
                        todoTag === tag
                          ? "bg-cozy-sakura/70 border-cozy-peach text-cozy-cocoa font-semibold"
                          : "bg-cozy-paper border-cozy-border text-cozy-latte"
                      }`}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-1.5">
                    {(
                      [
                        { id: "today", label: "今日待办" },
                        { id: "longterm", label: "长期清单" },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setTodoCategory(cat.id)}
                        className={`px-2.5 py-1 rounded-lg border transition-colors ${
                          todoCategory === cat.id
                            ? "bg-cozy-sakura/70 border-cozy-peach text-cozy-cocoa font-semibold"
                            : "bg-cozy-paper border-cozy-border text-cozy-latte"
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!todoText.trim()}
                    onClick={handleSubmit}
                    className="px-3.5 py-1.5 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper font-semibold shadow-journal-sm transition-colors disabled:bg-cozy-beige disabled:text-cozy-latte disabled:shadow-none"
                  >
                    添加待办
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  maxLength={24}
                  value={memoTitle}
                  onChange={(e) => setMemoTitle(e.target.value)}
                  placeholder="便签标题（可选）"
                  className="w-full rounded-xl bg-cozy-beige/45 border border-cozy-border px-3 py-1.5 text-xs text-cozy-cocoa placeholder:text-cozy-latte/80 focus:outline-none focus:border-cozy-peach select-text"
                />
                <textarea
                  ref={memoRef}
                  rows={4}
                  value={memoContent}
                  onChange={(e) => setMemoContent(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      handleSubmit();
                    }
                  }}
                  placeholder="写下你的灵感或备忘（Ctrl+Enter 保存）..."
                  className="w-full resize-none rounded-xl bg-cozy-beige/45 border border-cozy-border px-3 py-2 text-xs text-cozy-cocoa placeholder:text-cozy-latte/80 cozy-lined-paper focus:outline-none focus:border-cozy-peach select-text"
                />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] text-cozy-latte">
                    <span>纸色：</span>
                    {(
                      [
                        { id: "cream", label: "奶油白", cls: "bg-cozy-paper border-cozy-border" },
                        { id: "sakura", label: "樱花粉", cls: "bg-cozy-sakura border-cozy-peach/60" },
                        { id: "mint", label: "薄荷绿", cls: "bg-[#D8EDE0] border-cozy-sage" },
                      ] as const
                    ).map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        title={theme.label}
                        onClick={() => setMemoTheme(theme.id)}
                        className={`w-4 h-4 rounded-full border ${theme.cls} ${
                          memoTheme === theme.id
                            ? "ring-2 ring-cozy-peach ring-offset-1 ring-offset-cozy-paper"
                            : "opacity-80 hover:opacity-100"
                        }`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!memoTitle.trim() && !memoContent.trim()}
                    onClick={handleSubmit}
                    className="px-3.5 py-1.5 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-colors disabled:bg-cozy-beige disabled:text-cozy-latte disabled:shadow-none"
                  >
                    新建便签
                  </button>
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
});
