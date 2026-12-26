import { memo, useEffect, useId, useState } from "react";
import { Coffee, Pause, Play, RotateCcw } from "lucide-react";
import { JournalCard } from "../JournalCard";
import { useDesktopStore } from "../../stores/desktopStore";
import { useJournalStore } from "../../stores/journalStore";

type PomodoroPhase = "focus" | "break";

const PRESETS: ReadonlyArray<{ label: string; focus: number; rest: number }> = [
  { label: "25/5", focus: 25, rest: 5 },
  { label: "15/3", focus: 15, rest: 3 },
  { label: "45/10", focus: 45, rest: 10 },
];

function formatTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const PomodoroWidget = memo(function PomodoroWidget() {
  const mugClipId = useId();
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const isFullscreenPaused = useDesktopStore(
    (state) => state.isFullscreenPaused,
  );
  const focusToggleSeq = useDesktopStore((state) => state.focusToggleSeq);
  const consumeFocusToggle = useDesktopStore(
    (state) => state.consumeFocusToggle,
  );
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);
  const pomodoro = useJournalStore((state) => state.pomodoro);
  const pauseOnFullscreen = useJournalStore(
    (state) => state.wallpaper.pauseOnFullscreen,
  );
  const updatePomodoro = useJournalStore((state) => state.updatePomodoro);
  const toggleTimer = useJournalStore((state) => state.toggleTimer);
  const timer = pomodoro.timer;
  const task = useJournalStore((s) => timer?.todoId ? s.todos.find((t) => t.id === timer.todoId)?.text : undefined);
  const phase = timer?.phase ?? "focus";
  const end = timer?.endsAt;
  const isRunning = !!end;
  const [, tick] = useState(0);
  const remainingSeconds = end
    ? Math.max(0, Math.ceil((end - Date.now()) / 1000))
    : (timer?.remainingMs ?? pomodoro.focusMinutes * 60000) / 1000;
  const statusTip = task
    ? (isRunning ? "专注中 · " : "已暂停 · ") + task
    : phase === "break" && !isRunning ? "点击开始，休息一会儿" : null;

  const totalDuration =
    (phase === "focus" ? pomodoro.focusMinutes : pomodoro.breakMinutes) * 60;
  // During focus the hot cocoa slowly lowers (1 -> 0.08); during break it refills.
  const progress = Math.max(
    0,
    Math.min(1, remainingSeconds / Math.max(1, totalDuration)),
  );
  const fillRatio =
    phase === "focus" ? 0.08 + progress * 0.84 : 0.92 - progress * 0.78;
  const liquidTopY = 84 - fillRatio * 42; // mug interior spans y=42..84
  const showSteam = isRunning && !(isFullscreenPaused && pauseOnFullscreen);

  // Align countdown display updates to exact second boundaries and pause UI
  // ticks while hidden or fullscreen-paused (completion stays tracked by useFocusTimer).
  useEffect(() => {
    if (!end) return;
    let timerId = 0;
    const sleepPaused = isFullscreenPaused && pauseOnFullscreen;

    const scheduleNext = () => {
      window.clearTimeout(timerId);
      if (document.hidden || sleepPaused) return;
      const leftMs = end - Date.now();
      if (leftMs <= 0) {
        tick(Date.now());
        return;
      }
      const delay = Math.min(leftMs, Math.max(50, leftMs % 1000 || 1000));
      timerId = window.setTimeout(() => {
        tick(Date.now());
        scheduleNext();
      }, delay);
    };

    const onVisible = () => {
      if (!document.hidden && !sleepPaused) {
        tick(Date.now());
        scheduleNext();
      }
    };

    scheduleNext();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [end, isFullscreenPaused, pauseOnFullscreen]);

  useEffect(() => {
    if (consumeFocusToggle()) toggleTimer();
  }, [focusToggleSeq, consumeFocusToggle, toggleTimer]);

  const handleToggleRun = () => {
    toggleTimer();
    recordInteraction(isRunning ? "番茄钟：暂停计时" : "番茄钟：开始计时");
  };

  const handleSwitchPhase = (next: PomodoroPhase) => {
    updatePomodoro({ timer: {
      phase: next, endsAt: null,
      remainingMs: (next === "focus" ? pomodoro.focusMinutes : pomodoro.breakMinutes) * 60000,
    } });
  };
  const handleReset = () => {
    handleSwitchPhase(phase);
    recordInteraction("番茄钟：重置计时");
  };
  const handlePreset = (focus: number, rest: number) => {
    updatePomodoro({ focusMinutes: focus, breakMinutes: rest,
      timer: { phase, endsAt: null, remainingMs: (phase === "focus" ? focus : rest) * 60000 },
    });
  };

  return (
    <JournalCard
      title="热可可番茄钟"
      subtitle={`已喝 ${pomodoro.completedSessions} 杯`}
      icon={Coffee}
      accent="peach"
      layoutLocked={layoutLocked}
      bodyClassName="p-3 justify-between gap-2"
    >
      {/* Phase switch + presets */}
      <div className="flex items-center justify-between gap-1 shrink-0">
        <div className="flex items-center rounded-lg bg-cozy-beige border border-cozy-border p-0.5 text-[10px]">
          <button
            type="button"
            disabled={isRunning}
            onClick={() => handleSwitchPhase("focus")}
            className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
              phase === "focus"
                ? "bg-cozy-peach text-cozy-paper shadow-sm"
                : "text-cozy-latte hover:text-cozy-cocoa"
            }`}
          >
            专注
          </button>
          <button
            type="button"
            disabled={isRunning}
            onClick={() => handleSwitchPhase("break")}
            className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
              phase === "break"
                ? "bg-cozy-sage text-cozy-paper shadow-sm"
                : "text-cozy-latte hover:text-cozy-cocoa"
            }`}
          >
            休息
          </button>
        </div>

        <div className="flex items-center gap-1">
          {PRESETS.map((p) => {
            const active =
              pomodoro.focusMinutes === p.focus &&
              pomodoro.breakMinutes === p.rest;
            return (
              <button
                key={p.label}
                type="button"
                disabled={isRunning}
                title={isRunning ? "暂停后可切换预设" : undefined}
                onClick={() => handlePreset(p.focus, p.rest)}
                className={`px-1.5 py-0.5 rounded-md text-[10px] border transition-colors ${
                  active
                    ? "bg-cozy-sakura/70 border-cozy-peach text-cozy-cocoa font-semibold"
                    : "bg-cozy-paper border-cozy-border text-cozy-latte hover:text-cozy-cocoa"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Hand-drawn Hot Cocoa Mug + Timer */}
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-1">
        <svg
          viewBox="0 0 120 100"
          className="w-28 h-24 overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <clipPath id={mugClipId}>
              <path d="M31 40 H81 V69 C81 80, 72 86, 56 86 C40 86, 31 80, 31 69 Z" />
            </clipPath>
          </defs>

          {/* Animated steam wisps (only rendered while running and not fullscreen-paused) */}
          {showSteam && (
            <g
              stroke="#E5CFC2"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            >
              <path className="cozy-steam-1" d="M44 30 C40 24, 48 18, 44 12" />
              <path className="cozy-steam-2" d="M56 28 C60 22, 52 15, 56 8" />
              <path className="cozy-steam-3" d="M68 30 C64 24, 72 18, 68 12" />
            </g>
          )}

          {/* Saucer shadow */}
          <ellipse cx="56" cy="89" rx="34" ry="5" fill="#E5CFC2" opacity="0.55" />

          {/* Mug handle */}
          <path
            d="M82 47 C97 47, 97 73, 81 73"
            fill="none"
            stroke="#5C4638"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
          <path
            d="M82 47 C97 47, 97 73, 81 73"
            fill="none"
            stroke="#FDF6E9"
            strokeWidth="1.6"
            strokeLinecap="round"
          />

          {/* Mug outer ceramic shell */}
          <path
            d="M29 38 H83 V69 C83 82, 72 88, 56 88 C40 88, 29 82, 29 69 Z"
            fill="#FDF6E9"
            stroke="#5C4638"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />

          {/* Animated cocoa liquid level inside mug */}
          <g clipPath={`url(#${mugClipId})`}>
            <rect
              x="29"
              y={liquidTopY}
              width="54"
              height={92 - liquidTopY}
              fill={phase === "focus" ? "#8E6751" : "#86B392"}
              style={{ transition: "y 0.3s linear, height 0.3s linear" }}
            />
            {/* Foam surface & tiny marshmallows */}
            <ellipse
              cx="56"
              cy={liquidTopY}
              rx="26"
              ry="3.6"
              fill={phase === "focus" ? "#F7EBD9" : "#EEF6F0"}
              style={{ transition: "cy 0.3s linear" }}
            />
            <rect
              x="43"
              y={liquidTopY - 3.5}
              width="7"
              height="4.5"
              rx="1.8"
              fill="#FDF6E9"
              stroke="#E5CFC2"
              strokeWidth="0.9"
              style={{ transition: "y 0.3s linear" }}
            />
            <rect
              x="60"
              y={liquidTopY - 3}
              width="6.5"
              height="4.2"
              rx="1.8"
              fill="#FDF6E9"
              stroke="#E5CFC2"
              strokeWidth="0.9"
              style={{ transition: "y 0.3s linear" }}
            />
          </g>

          {/* Mug rim & cute peach heart */}
          <ellipse
            cx="56"
            cy="38"
            rx="27"
            ry="5"
            fill="#F7EBD9"
            stroke="#5C4638"
            strokeWidth="2"
          />
          <path
            d="M56 68 C56 68 50 64 50 60.5 C50 58.6 51.6 57.5 53.3 57.5 C54.5 57.5 55.4 58.2 56 59.1 C56.6 58.2 57.5 57.5 58.7 57.5 C60.4 57.5 62 58.6 62 60.5 C62 64 56 68 56 68 Z"
            fill="#E8989A"
            opacity="0.9"
          />
        </svg>

        <div className="font-display text-3xl font-semibold text-cozy-cocoa leading-none tracking-wide">
          {formatTime(remainingSeconds)}
        </div>

        <div className="text-[10px] text-cozy-latte h-3.5 text-center truncate max-w-full">
          {statusTip ??
            (isRunning
              ? phase === "focus"
                ? "正在温热专注中..."
                : "正在悠闲小憩..."
              : "点击开始泡一杯热可可")}
        </div>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-2 shrink-0">
        <button
          type="button"
          onClick={handleToggleRun}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-xs font-semibold shadow-journal-sm transition-colors"
        >
          {isRunning ? (
            <>
              <Pause className="w-3.5 h-3.5" />
              暂停
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" />
              开始
            </>
          )}
        </button>

        <button
          type="button"
          onClick={handleReset}
          aria-label="重置计时"
          className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-cozy-beige hover:bg-cozy-sakura/65 border border-cozy-border text-cozy-cocoa transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </JournalCard>
  );
});
