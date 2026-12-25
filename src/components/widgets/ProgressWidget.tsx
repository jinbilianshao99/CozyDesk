import { memo, useCallback, useId, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Pencil, Plus, Target, Trash2, X } from "lucide-react";
import { JournalCard } from "../JournalCard";
import { TwinkleStarsSticker } from "../HandDrawnStickers";
import { useDesktopStore } from "../../stores/desktopStore";
import {
  useJournalStore,
  type PlanDotColor,
  type PlanItem,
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

const DOT_CLASS_MAP: Record<PlanDotColor, string> = {
  pink: "bg-cozy-peach",
  green: "bg-cozy-sage",
  blue: "bg-cozy-sky",
  purple: "bg-cozy-lavender",
  yellow: "bg-cozy-star",
};

const STAR_PATH =
  "M12 2.6 L14.9 8.6 L21.5 9.5 L16.7 14.1 L17.9 20.6 L12 17.5 L6.1 20.6 L7.3 14.1 L2.5 9.5 L9.1 8.6 Z";

const InteractiveStar = memo(function InteractiveStar({
  index,
  value,
  onSelectHalf,
  onSelectFull,
}: {
  index: number;
  value: number;
  onSelectHalf: (starIdx: number) => void;
  onSelectFull: (starIdx: number) => void;
}) {
  const clipId = useId();
  const fillAmount = Math.max(0, Math.min(1, value - (index - 1)));
  const isFull = fillAmount >= 1;
  const isHalf = fillAmount >= 0.5 && fillAmount < 1;

  return (
    <motion.div
      initial={false}
      className="relative w-5 h-5 shrink-0 select-none"
      animate={{ scale: isFull ? [1, 1.2, 1] : isHalf ? [1, 1.12, 1] : 1 }}
      transition={{ type: "spring", stiffness: 420, damping: 18 }}
    >
      <svg
        viewBox="0 0 24 24"
        className="w-5 h-5 pointer-events-none"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width="12" height="24" />
          </clipPath>
        </defs>
        {/* Base hollow star */}
        <path
          d={STAR_PATH}
          fill="#FDF6E9"
          stroke={fillAmount > 0 ? "#D4A84E" : "#E5CFC2"}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Half fill */}
        {isHalf && (
          <path
            d={STAR_PATH}
            fill="#F6D574"
            stroke="#D4A84E"
            strokeWidth="1.8"
            strokeLinejoin="round"
            clipPath={`url(#${clipId})`}
          />
        )}
        {/* Full fill */}
        {isFull && (
          <path
            d={STAR_PATH}
            fill="#F6D574"
            stroke="#D4A84E"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        )}
      </svg>

      {/* Left half hit zone (half star) */}
      <button
        type="button"
        onClick={() => onSelectHalf(index)}
        aria-label={`设为 ${index - 0.5} 颗星`}
        title={`点击左侧设为 ${index - 0.5} 星`}
        className="absolute inset-y-0 left-0 w-1/2 cursor-pointer"
      />
      {/* Right half hit zone (full star) */}
      <button
        type="button"
        onClick={() => onSelectFull(index)}
        aria-label={`设为 ${index} 颗星`}
        title={`点击右侧设为 ${index} 星`}
        className="absolute inset-y-0 right-0 w-1/2 cursor-pointer"
      />
    </motion.div>
  );
});

const NewPlanForm = memo(function NewPlanForm({
  onSubmit,
}: {
  onSubmit: (title: string, color: PlanDotColor) => void;
}) {
  const [newTitle, setNewTitle] = useState("");
  const [newColor, setNewColor] = useState<PlanDotColor>("pink");

  const handleAddSubmit = () => {
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    onSubmit(trimmed, newColor);
    setNewTitle("");
    setNewColor("pink");
  };

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: "auto" }}
      exit={{ opacity: 0, height: 0 }}
      className="overflow-hidden shrink-0"
    >
      <div className="p-2 rounded-xl bg-cozy-beige/70 border border-dashed border-cozy-peach/65 flex flex-col gap-2 mb-1">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            maxLength={24}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleAddSubmit();
            }}
            placeholder="输入新的手账计划名称..."
            className="flex-1 min-w-0 rounded-lg bg-cozy-paper border border-cozy-border px-2.5 py-1 text-xs text-cozy-cocoa placeholder:text-cozy-latte focus:outline-none focus:border-cozy-peach select-text"
          />
          <button
            type="button"
            onClick={handleAddSubmit}
            className="px-2.5 py-1 rounded-lg bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold transition-colors shrink-0"
          >
            添加
          </button>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-cozy-latte">
          <span>分类圆点：</span>
          {COLOR_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setNewColor(opt.id)}
              title={opt.label}
              aria-label={opt.label}
              className={`w-4 h-4 rounded-full ${opt.dotClass} border transition-transform ${
                newColor === opt.id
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

const PlanRow = memo(function PlanRow({
  item,
  onUpdate,
  onSetStars,
  onDelete,
}: {
  item: PlanItem;
  onUpdate: (
    id: string,
    patch: { title: string; color: PlanDotColor },
  ) => void;
  onSetStars: (id: string, title: string, stars: number) => void;
  onDelete: (id: string, title: string) => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(item.title);
  const [editColor, setEditColor] = useState<PlanDotColor>(item.color);

  const startEdit = () => {
    setEditTitle(item.title);
    setEditColor(item.color);
    setIsEditing(true);
  };

  const commitEdit = () => {
    onUpdate(item.id, { title: editTitle, color: editColor });
    setIsEditing(false);
  };

  const handleSelectHalf = useCallback(
    (starIdx: number) => {
      const target =
        item.stars === starIdx - 0.5 ? starIdx - 1 : starIdx - 0.5;
      onSetStars(item.id, item.title, target);
    },
    [item.id, item.title, item.stars, onSetStars],
  );

  const handleSelectFull = useCallback(
    (starIdx: number) => {
      const target = item.stars === starIdx ? starIdx - 0.5 : starIdx;
      onSetStars(item.id, item.title, target);
    },
    [item.id, item.title, item.stars, onSetStars],
  );

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.2 }}
      className="group rounded-xl bg-cozy-beige/45 hover:bg-cozy-beige/80 border border-cozy-border/80 px-2.5 py-2 transition-colors"
    >
      {isEditing ? (
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={24}
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitEdit();
                if (e.key === "Escape") setIsEditing(false);
              }}
              className="flex-1 min-w-0 rounded-lg bg-cozy-paper border border-cozy-peach px-2 py-0.5 text-xs text-cozy-cocoa focus:outline-none select-text"
            />
            <button
              type="button"
              onClick={commitEdit}
              aria-label="保存修改"
              className="w-6 h-6 rounded-lg bg-cozy-peach text-cozy-paper flex items-center justify-center"
            >
              <Check className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              aria-label="取消修改"
              className="w-6 h-6 rounded-lg bg-cozy-paper border border-cozy-border text-cozy-latte flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            {COLOR_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setEditColor(opt.id)}
                title={opt.label}
                className={`w-4 h-4 rounded-full ${opt.dotClass} border ${
                  editColor === opt.id
                    ? "border-cozy-cocoa scale-125"
                    : "border-cozy-paper"
                }`}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 border border-cozy-paper shadow-sm ${DOT_CLASS_MAP[item.color]}`}
            />
            <span
              className="text-xs font-medium text-cozy-cocoa truncate"
              title={item.title}
            >
              {item.title}
            </span>
          </div>

          {/* 5 Interactive Half/Full Stars */}
          <div className="flex items-center gap-0.5 shrink-0">
            {[1, 2, 3, 4, 5].map((starIdx) => (
              <InteractiveStar
                key={starIdx}
                index={starIdx}
                value={item.stars}
                onSelectHalf={handleSelectHalf}
                onSelectFull={handleSelectFull}
              />
            ))}
            <span className="font-display text-[11px] text-cozy-latte w-6 text-right ml-0.5">
              {item.stars}
            </span>
          </div>

          {/* Hover Edit / Delete */}
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
            <button
              type="button"
              onClick={startEdit}
              aria-label={`编辑 ${item.title}`}
              className="w-5 h-5 rounded-md hover:bg-cozy-paper text-cozy-latte hover:text-cozy-cocoa flex items-center justify-center"
            >
              <Pencil className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(item.id, item.title)}
              aria-label={`删除 ${item.title}`}
              className="w-5 h-5 rounded-md hover:bg-cozy-coral/15 text-cozy-latte hover:text-cozy-coral flex items-center justify-center"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
});

export const ProgressWidget = memo(function ProgressWidget() {
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);
  const plans = useJournalStore((state) => state.plans);
  const addPlan = useJournalStore((state) => state.addPlan);
  const updatePlan = useJournalStore((state) => state.updatePlan);
  const setPlanStars = useJournalStore((state) => state.setPlanStars);
  const deletePlan = useJournalStore((state) => state.deletePlan);

  const [isAdding, setIsAdding] = useState(false);

  const totalStars = plans.reduce((acc, item) => acc + item.stars, 0);
  const maxTotalStars = plans.length * 5;
  const totalPercent =
    maxTotalStars === 0 ? 0 : Math.round((totalStars / maxTotalStars) * 100);
  const avgStars =
    plans.length === 0 ? 0 : Math.round((totalStars / plans.length) * 10) / 10;

  const handleAddSubmit = useCallback(
    (title: string, color: PlanDotColor) => {
      addPlan(title, color);
      setIsAdding(false);
      recordInteraction("计划进度：新增计划项");
    },
    [addPlan, recordInteraction],
  );

  const handleUpdate = useCallback(
    (id: string, patch: { title: string; color: PlanDotColor }) => {
      updatePlan(id, patch);
      recordInteraction("计划进度：更新计划项");
    },
    [updatePlan, recordInteraction],
  );

  const handleSetStars = useCallback(
    (id: string, title: string, target: number) => {
      setPlanStars(id, target);
      recordInteraction(`计划进度：${title} ${target} 星`);
    },
    [setPlanStars, recordInteraction],
  );

  const handleDelete = useCallback(
    (id: string, title: string) => {
      deletePlan(id);
      recordInteraction(`计划进度：删除 ${title}`);
    },
    [deletePlan, recordInteraction],
  );

  return (
    <JournalCard
      title="计划进度"
      subtitle={`均分 ${avgStars}/5`}
      icon={Target}
      accent="star"
      layoutLocked={layoutLocked}
      delay={0.08}
      cornerSticker={
        <TwinkleStarsSticker className="w-11 h-10 -rotate-[6deg]" />
      }
      bodyClassName="p-3 gap-2"
      headerRight={
        <button
          type="button"
          onClick={() => setIsAdding((v) => !v)}
          className="inline-flex items-center gap-1 px-2 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-beige border border-cozy-border text-[11px] font-medium text-cozy-cocoa transition-colors"
        >
          {isAdding ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
          {isAdding ? "收起" : "新增"}
        </button>
      }
    >
      {/* Inline New Plan Form */}
      <AnimatePresence initial={false}>
        {isAdding && <NewPlanForm onSubmit={handleAddSubmit} />}
      </AnimatePresence>

      {/* Summary Progress Bar */}
      {plans.length > 0 && (
        <div className="shrink-0 rounded-xl bg-cozy-beige/55 border border-cozy-border/80 px-2.5 py-1.5 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-medium text-cozy-latte">
            <span>
              总进度{" "}
              <strong className="font-display text-cozy-cocoa">
                {totalStars}
              </strong>{" "}
              / {maxTotalStars} ★
            </span>
            <span
              className="font-display font-semibold"
              style={{ color: "var(--cozy-mod-accent, var(--cozy-peach))" }}
            >
              {totalPercent}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-cozy-paper border border-cozy-border/75 overflow-hidden">
            <motion.div
              initial={false}
              animate={{ width: `${totalPercent}%` }}
              transition={{ type: "spring", stiffness: 180, damping: 22 }}
              className="h-full rounded-full bg-gradient-to-r from-cozy-peach to-cozy-star"
            />
          </div>
        </div>
      )}

      {/* Plans List */}
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2 p-1.5 rounded-xl bg-cozy-paper/60 border border-cozy-border/70 cozy-dot-grid">
        {plans.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-cozy-latte border border-dashed border-cozy-border rounded-xl p-4">
            还没有计划项，点右上角“新增”开始打卡吧
          </div>
        ) : (
          <AnimatePresence initial={false}>
            {plans.map((item) => (
              <PlanRow
                key={item.id}
                item={item}
                onUpdate={handleUpdate}
                onSetStars={handleSetStars}
                onDelete={handleDelete}
              />
            ))}
          </AnimatePresence>
        )}
      </div>

      <div className="text-[10px] text-cozy-latte/90 px-0.5 shrink-0 flex items-center justify-between">
        <span>点击星星左半为半星、右半为整星</span>
        <span>共 {plans.length} 项计划</span>
      </div>
    </JournalCard>
  );
});
