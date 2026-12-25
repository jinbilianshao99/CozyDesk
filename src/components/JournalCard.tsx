import type { ReactNode } from "react";
import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";

interface JournalCardProps {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  accent?: "peach" | "sky" | "coral" | "star" | "sage";
  layoutLocked: boolean;
  delay?: number;
  headerRight?: ReactNode;
  cornerSticker?: ReactNode;
  tapeColorClass?: string;
  cardClassName?: string;
  bodyClassName?: string;
  children: ReactNode;
}

const ACCENT_MAP = {
  peach: {
    badge: "bg-cozy-sakura/80 text-cozy-cocoa border-cozy-peach/45",
    iconColor: "var(--cozy-coral)",
    tape: "bg-cozy-sakura/85",
  },
  sky: {
    badge: "bg-cozy-sky/18 text-cozy-sky border-cozy-sky/40",
    iconColor: "var(--cozy-sky)",
    tape: "bg-cozy-sky/25",
  },
  coral: {
    badge: "bg-cozy-coral/15 text-cozy-coral border-cozy-coral/35",
    iconColor: "var(--cozy-coral)",
    tape: "bg-cozy-peach/45",
  },
  star: {
    badge:
      "bg-[rgb(246_213_116/calc(0.35*var(--cozy-surface-alpha,1)))] text-cozy-cocoa border-[rgb(212_168_78/calc(0.5*var(--cozy-surface-alpha,1)))]",
    iconColor: "var(--cozy-star-stroke)",
    tape: "bg-cozy-star/45",
  },
  sage: {
    badge: "bg-cozy-mint text-cozy-cocoa border-cozy-mint-border",
    iconColor: "var(--cozy-sage)",
    tape: "bg-cozy-mint-border/75",
  },
} as const;

export function JournalCard({
  title,
  subtitle,
  icon: Icon,
  accent = "peach",
  layoutLocked,
  delay = 0,
  headerRight,
  cornerSticker,
  tapeColorClass,
  cardClassName = "",
  bodyClassName = "p-3.5",
  children,
}: JournalCardProps) {
  const styles = ACCENT_MAP[accent];

  return (
    <motion.section
      initial={{ opacity: 0, y: 14, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.38, delay, ease: [0.22, 1, 0.36, 1] }}
      className={`cozy-paper-card flex flex-col min-h-0 h-full overflow-visible ${cardClassName} ${
        !layoutLocked ? "!border-dashed !border-cozy-peach" : ""
      }`}
    >
      {/* Top translucent washi tape */}
      <div
        className={`cozy-washi-tape cozy-washi-pattern ${tapeColorClass ?? styles.tape}`}
        aria-hidden="true"
      />

      {/* Hand-drawn corner sticker decoration */}
      {cornerSticker && (
        <div
          className="pointer-events-none select-none absolute -top-3.5 -right-2.5 z-20 drop-shadow-[0_3px_6px_rgba(138,102,82,0.16)]"
          style={{ opacity: "var(--cozy-surface-alpha, 1)" }}
          aria-hidden="true"
        >
          {cornerSticker}
        </div>
      )}

      {/* Card header strip */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-3.5 py-2 bg-gradient-to-r from-cozy-sakura/55 via-cozy-sakura/35 to-cozy-beige/45 border-b border-cozy-border/90 rounded-t-[16px] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-cozy-paper border border-cozy-border flex items-center justify-center shrink-0">
            <Icon
              className="w-3.5 h-3.5"
              style={{
                color: `var(--cozy-custom-accent, ${styles.iconColor})`,
              }}
              strokeWidth={2.2}
            />
          </div>
          <h2 className="font-display text-sm font-semibold text-cozy-cocoa truncate">
            {title}
          </h2>
          {subtitle && (
            <span
              className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full border shrink-0 ${styles.badge}`}
            >
              {layoutLocked ? subtitle : "可编辑预览"}
            </span>
          )}
        </div>

        {headerRight && (
          <div className="flex items-center gap-1.5 shrink-0 pr-8">
            {headerRight}
          </div>
        )}
      </div>

      {/* Card body */}
      <div
        className={`relative z-10 flex-1 min-h-0 flex flex-col ${bodyClassName}`}
      >
        {children}
      </div>
    </motion.section>
  );
}
