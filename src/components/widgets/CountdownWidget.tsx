import { memo, useCallback, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarHeart, Plus, Trash2, X } from "lucide-react";
import { JournalCard } from "../JournalCard";
import { useLocalDay } from "../../lib/localDay";
import { useDesktopStore } from "../../stores/desktopStore";
import {
  useJournalStore,
  type PlanDotColor,
} from "../../stores/journalStore";

const COLOR_OPTIONS: ReadonlyArray<{
  id: PlanDotColor;
  label: string;
  dotClass: string;
}> = [
  { id: "pink", label: "樱花粉", dotClass: "bg-cozy-peach" },
  { id: "green", label: "薄荷绿", dotClass: "bg-cozy-sage" },
  { id: "blue", label: "晴空蓝", dotClass: "bg-cozy-sky" },
  { id: "purple", label: "薰衣草", dotClass: "bg-cozy-lavender" },
  { id: "yellow", label: "奶油黄", dotClass: "bg-cozy-star" },
];

const DOT_MAP: Record<PlanDotColor, string> = {
  pink: "bg-cozy-peach",
  green: "bg-cozy-sage",
  blue: "bg-cozy-sky",
  purple: "bg-cozy-lavender",
  yellow: "bg-cozy-star",
};

function computeDaysRemaining(dateKey: string, todayUtc: number): number {
  const [y, m, d] = dateKey.split("-").map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

function defaultFutureDate(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const CountdownAddForm = memo(function CountdownAddForm({
  onAdd,
}: {
  onAdd: (title: string, targetDate: string, color: PlanDotColor) => void;
}) {
  const [title, setTitle] = useState("");
  const [targetDate, setTargetDate] = useState(defaultFutureDate);
  const [color, setColor] = useState<PlanDotColor>("pink");

  const handleAdd = () => {
    const trimmed = title.trim();
    if (!trimmed || !targetDate) return;
    onAdd(trimmed, targetDate, color);
    setTitle("");
  };

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden shrink-0"
    >
      <div className="p-2 rounded-xl bg-cozy-beige/70 border border-dashed border-cozy-peach/65 flex flex-col gap-1.5 mb-1">
        <input
          type="text"
          maxLength={16}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleAdd();
          }}
          placeholder="目标名称（如放假、生日）"
          className="w-full rounded-lg bg-cozy-paper border border-cozy-border px-2 py-1 text-xs text-cozy-cocoa focus:outline-none focus:border-cozy-peach select-text"
        />
        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            className="flex-1 min-w-0 rounded-lg bg-cozy-paper border border-cozy-border px-2 py-1 text-[11px] text-cozy-cocoa focus:outline-none focus:border-cozy-peach"
          />
          <button
            type="button"
            onClick={handleAdd}
            className="px-2.5 py-1 rounded-lg bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shrink-0"
          >
            保存
          </button>
        </div>
        <div className="flex items-center gap-1.5">
          {COLOR_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setColor(opt.id)}
              title={opt.label}
              className={`w-3.5 h-3.5 rounded-full ${opt.dotClass} border ${
                color === opt.id
                  ? "border-cozy-cocoa scale-125"
                  : "border-cozy-paper"
              }`}
            />
          ))}
        </div>
      </div>
    </motion.div>
  );
});

export const CountdownWidget = memo(function CountdownWidget() {
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);
  const countdowns = useJournalStore((state) => state.countdowns);
  const addCountdown = useJournalStore((state) => state.addCountdown);
  const deleteCountdown = useJournalStore((state) => state.deleteCountdown);

  const [isAdding, setIsAdding] = useState(false);
  const [pinnedId, setPinnedId] = useState<string | null>(null);

  const now = useLocalDay();
  const enriched = useMemo(() => {
    const todayUtc = Date.UTC(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
    );
    return countdowns
      .map((item) => ({
        ...item,
        days: computeDaysRemaining(item.targetDate, todayUtc),
      }))
      .sort((a, b) => {
        // Upcoming dates first (nearest to farthest), past dates after.
        const aFuture = a.days >= 0;
        const bFuture = b.days >= 0;
        if (aFuture !== bFuture) return aFuture ? -1 : 1;
        return aFuture ? a.days - b.days : b.days - a.days;
      });
  }, [countdowns, now]);

  const hero =
    enriched.find((item) => item.id === pinnedId) ?? enriched[0] ?? null;

  const handleAdd = useCallback(
    (title: string, targetDate: string, color: PlanDotColor) => {
      addCountdown(title, targetDate, color);
      setIsAdding(false);
      recordInteraction("倒数日：添加目标日期");
    },
    [addCountdown, recordInteraction],
  );

  return (
    <JournalCard
      title="重要倒数日"
      icon={CalendarHeart}
      accent="coral"
      layoutLocked={layoutLocked}
      bodyClassName="p-3 gap-2"
      headerRight={
        <button
          type="button"
          onClick={() => setIsAdding((v) => !v)}
          className="inline-flex items-center gap-0.5 px-2 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/55 border border-cozy-border text-[11px] font-medium text-cozy-cocoa transition-colors"
        >
          {isAdding ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
          {isAdding ? "收起" : "添加"}
        </button>
      }
    >
      {/* Inline add form */}
      <AnimatePresence initial={false}>
        {isAdding && <CountdownAddForm onAdd={handleAdd} />}
      </AnimatePresence>

      {/* Tear-off Hero Calendar Sheet */}
      {hero ? (
        <div className="rounded-2xl bg-cozy-paper border border-cozy-border shadow-journal-sm overflow-hidden shrink-0">
          <div className="relative flex items-center justify-between px-3 py-1.5 bg-cozy-sakura/60 border-b border-dashed border-cozy-peach/65">
            <span className="w-2 h-2 rounded-full bg-cozy-paper border border-cozy-border" />
            <span className="text-[11px] font-semibold text-cozy-cocoa truncate px-1">
              {hero.title}
            </span>
            <span className="w-2 h-2 rounded-full bg-cozy-paper border border-cozy-border" />
          </div>

          <div className="px-3 py-2 flex items-baseline justify-center gap-1">
            {hero.days === 0 ? (
              <span
                className="font-display text-2xl font-semibold"
                style={{
                  color: "var(--cozy-custom-accent, var(--cozy-coral))",
                }}
              >
                就是今天！
              </span>
            ) : (
              <>
                <span className="text-[11px] text-cozy-latte">
                  {hero.days > 0 ? "还有" : "已过"}
                </span>
                <span
                  className={`font-display text-4xl font-semibold leading-none ${
                    hero.days > 0 ? "" : "text-cozy-latte"
                  }`}
                  style={
                    hero.days > 0
                      ? {
                          color: "var(--cozy-custom-accent, var(--cozy-coral))",
                        }
                      : undefined
                  }
                >
                  {Math.abs(hero.days)}
                </span>
                <span className="text-[11px] text-cozy-latte">天</span>
              </>
            )}
          </div>
          <div className="text-center text-[10px] text-cozy-latte pb-1.5">
            目标日期：{hero.targetDate}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-cozy-border p-3 text-center text-xs text-cozy-latte">
          点击右上角“添加”记下期待的日子
        </div>
      )}

      {/* Compact Countdown List */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 pr-0.5">
        {enriched.map((item) => {
          const isHero = hero?.id === item.id;
          return (
            <div
              key={item.id}
              className={`group flex items-center justify-between gap-2 px-2 py-1 rounded-xl border text-[11px] transition-colors ${
                isHero
                  ? "bg-cozy-sakura/35 border-cozy-peach/50"
                  : "bg-cozy-beige/40 hover:bg-cozy-beige/80 border-transparent"
              }`}
            >
              <button
                type="button"
                onClick={() => setPinnedId(item.id)}
                className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${DOT_MAP[item.color]}`}
                />
                <span className="truncate font-medium text-cozy-cocoa">
                  {item.title}
                </span>
              </button>

              <span className="font-display text-cozy-latte shrink-0">
                {item.days === 0
                  ? "今天"
                  : item.days > 0
                    ? `${item.days}天`
                    : `+${Math.abs(item.days)}天`}
              </span>

              <button
                type="button"
                onClick={() => {
                  deleteCountdown(item.id);
                  if (pinnedId === item.id) setPinnedId(null);
                  recordInteraction(`倒数日：删除 ${item.title}`);
                }}
                aria-label={`删除 ${item.title}`}
                className="opacity-0 group-hover:opacity-100 w-4 h-4 rounded hover:bg-cozy-coral/15 text-cozy-latte hover:text-cozy-coral flex items-center justify-center shrink-0"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    </JournalCard>
  );
});
