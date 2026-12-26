import { memo, useMemo, useState } from "react";
import { AnimatePresence, motion, type MotionStyle } from "framer-motion";
import { Eye, EyeOff, RotateCcw, Sparkles } from "lucide-react";
import { buildModuleTypographyStyle } from "../lib/typographyTypes";
import { useLocalDay } from "../lib/localDay";
import { useDesktopStore } from "../stores/desktopStore";
import { useJournalStore } from "../stores/journalStore";

const HEALING_QUOTES: ReadonlyArray<string> = [
  "把平凡的日子，折成带香气的小纸船。",
  "慢一点也没关系，太阳也会在傍晚准时温柔。",
  "今天也请好好喝水、晒晒阳光、夸夸自己。",
  "所有可爱的小确幸，都会在认真生活里发生。",
  "风吹过书页的声音，是季节寄来的明信片。",
  "不必急着赶路，路边的小花也在等你抬头。",
  "把烦恼轻轻放在昨日，今早重新泡一杯热茶。",
  "你已经做得很好啦，剩下的交给时间慢慢酿。",
  "愿今天的风，带来刚好喜欢的温度与好消息。",
  "认真吃一顿热乎的饭，是对自己最直接的拥抱。",
  "生活偶尔起雾，但暖黄的小灯始终在亮着。",
  "把喜欢的事情排在清单第一行，哪怕只做十分钟。",
  "云朵慢慢飘，你也可以按照自己的节奏长大。",
  "留一点空白给发呆、听歌和轻轻深呼吸。",
  "这一刻的安静与整洁，就是最踏实的小幸福。",
  "世界很吵，记得在心里留一处奶油色的角落。",
  "把每一个小小完成，都变成今天闪亮的小星星。",
  "温柔是一种力量，能把日子烘得像刚烤好的面包。",
  "别忘了抬头看看今天的云，它每天都不重样。",
  "写下来的小愿望，会悄悄长出实现的翅膀。",
  "哪怕只有半颗星的进步，也值得轻轻划上勾。",
  "愿你眼里有光，口袋里有糖，桌上常有花。",
  "天冷的时候，就把心情也调成暖烘烘的米色。",
  "晚风会吹散疲惫，明天依然有很多可爱等待相遇。",
];

function getDailyQuoteIndex(date: Date): number {
  const daySeed =
    date.getFullYear() * 372 + (date.getMonth() + 1) * 31 + date.getDate();
  return Math.abs(daySeed) % HEALING_QUOTES.length;
}

export const DailyQuoteSticker = memo(function DailyQuoteSticker() {
  const quote = useJournalStore((state) => state.quote);
  const updateQuote = useJournalStore((state) => state.updateQuote);
  const brightness = useDesktopStore((s) => s.wallpaperLight);
  const veil = useJournalStore((s) => s.wallpaper.autoInk ? s.wallpaper.dimOverlay : 0);
  const wallpaperLight = brightness === null ? null : brightness * (1 - veil) + 0.96 * veil;
  const globalPrimary = useJournalStore(
    (state) => state.typography.global.primary,
  );
  const globalSecondary = useJournalStore(
    (state) => state.typography.global.secondary,
  );
  const globalAccent = useJournalStore(
    (state) => state.typography.global.accent,
  );
  const textShadow = useJournalStore((state) => state.typography.textShadow);
  const quoteOverride = useJournalStore(
    (state) => state.typography.modules.quote,
  );
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const dailyText = HEALING_QUOTES[getDailyQuoteIndex(useLocalDay())];

  const quoteStyle = useMemo(
    () =>
      buildModuleTypographyStyle({
        wallpaperLight,
        target: "quote",
        global: {
          primary: globalPrimary,
          secondary: globalSecondary,
          accent: globalAccent,
        },
        textShadow,
        override: quoteOverride,
        surfaceAlpha: quote.opacity,
      }),
    [
      wallpaperLight,
      globalPrimary,
      globalSecondary,
      globalAccent,
      textShadow,
      quoteOverride,
      quote.opacity,
    ],
  );

  const displayedText = quote.customText || dailyText;

  const openEditor = () => {
    setDraft(quote.customText ?? dailyText);
    setEditing(true);
  };

  const handleSave = () => {
    updateQuote({ customText: draft.trim() || null, hidden: false });
    setEditing(false);
  };

  const handleResetDaily = () => {
    updateQuote({ customText: null, hidden: false });
    setEditing(false);
  };

  // When hidden in locked view, disappear cleanly from desktop.
  if (quote.hidden && layoutLocked) {
    return null;
  }

  return (
    <div
      data-cozy-interactive="true"
      data-cozy-guide-target="quote"
      className="fixed left-[216px] top-5 z-10 max-w-[280px] select-none"
      aria-label="每日治愈语录贴片"
    >
      {quote.hidden && !layoutLocked ? (
        <button
          type="button"
          onClick={() => updateQuote({ hidden: false })}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cozy-paper/80 border border-dashed border-cozy-peach text-[11px] font-medium text-cozy-latte hover:text-cozy-cocoa shadow-journal-sm"
        >
          <Eye className="w-3.5 h-3.5 text-cozy-peach" />
          恢复左上角语录贴片
        </button>
      ) : (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          onDoubleClick={openEditor}
          title="双击可自定义或隐藏语录贴片"
          style={quoteStyle as MotionStyle}
          className={`cozy-widget-surface group cursor-text px-3 py-2 transition-all rounded-2xl ${
            !layoutLocked
              ? "border border-dashed border-cozy-peach/65 bg-cozy-paper/75"
              : "bg-cozy-paper/70 border border-cozy-border/45 hover:bg-cozy-paper/85 shadow-journal-sm"
          }`}
        >
          <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-cozy-latte/90 mb-1">
            <Sparkles
              className="w-3 h-3"
              style={{ color: "var(--cozy-mod-accent, var(--cozy-peach))" }}
              strokeWidth={2.2}
            />
            <span>{quote.customText ? "我的今日便签" : "每日治愈语录"}</span>
            <span className="opacity-0 group-hover:opacity-100 transition-opacity font-normal text-cozy-latte/75">
              · 双击编辑
            </span>
          </div>

          <p className="font-display text-[15px] leading-relaxed text-cozy-cocoa/90">
            “{displayedText}”
          </p>

          {/* Gentle hand-drawn underline flourish */}
          <svg
            viewBox="0 0 180 12"
            fill="none"
            className="w-28 h-2.5 mt-2 opacity-75"
            style={{ color: "var(--cozy-mod-accent, var(--cozy-peach))" }}
            aria-hidden="true"
          >
            <path
              d="M2 8 Q46 2 92 7 T178 5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        </motion.div>
      )}

      {/* Double-click inline editor popover */}
      <AnimatePresence>
        {editing && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="cozy-opaque-popover mt-2 w-[272px] rounded-[18px] bg-cozy-paper border-[1.5px] border-cozy-peach/65 shadow-journal p-3 flex flex-col gap-2"
          >
            <textarea
              rows={2}
              maxLength={64}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSave();
                }
                if (e.key === "Escape") setEditing(false);
              }}
              aria-label="编辑治愈语录"
              placeholder="写一句暖心短句..."
              className="w-full resize-none rounded-xl bg-cozy-beige/55 border border-cozy-border px-2.5 py-1.5 text-xs text-cozy-cocoa placeholder:text-cozy-latte focus:outline-none focus:border-cozy-peach select-text"
            />
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleResetDaily}
                  title="恢复今日默认语录"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/55 border border-cozy-border text-[10px] text-cozy-cocoa"
                >
                  <RotateCcw className="w-3 h-3" />
                  每日默认
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateQuote({ hidden: true });
                    setEditing(false);
                  }}
                  title="隐藏语录贴片"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cozy-paper hover:bg-cozy-coral/12 border border-cozy-border text-[10px] text-cozy-latte hover:text-cozy-coral"
                >
                  <EyeOff className="w-3 h-3" />
                  隐藏
                </button>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="px-2 py-1 rounded-lg text-[10px] text-cozy-latte hover:text-cozy-cocoa"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  className="px-2.5 py-1 rounded-lg bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[10px] font-semibold"
                >
                  保存
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
