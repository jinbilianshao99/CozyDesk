import { Suspense, lazy, memo, useCallback, useEffect, useMemo, useState } from "react";
import { Rnd, type RndDragCallback, type RndResizeCallback } from "react-rnd";
import { Eye, EyeOff, GripHorizontal, Lock, Palette, RotateCcw } from "lucide-react";
import { MemoWidget } from "./widgets/MemoWidget";
import { ProgressWidget } from "./widgets/ProgressWidget";
import { TodoWidget } from "./widgets/TodoWidget";
import {
  buildModuleTypographyStyle,
  hasModuleOverride,
} from "../lib/typographyTypes";
import { useDesktopStore } from "../stores/desktopStore";
import {
  ALL_WIDGET_IDS,
  GRID_SNAP,
  WIDGET_LABELS,
  WIDGET_MIN_SIZE,
  computeDefaultLayouts,
  useJournalStore,
  type WidgetId,
  type WidgetLayout,
} from "../stores/journalStore";

const LazyCalendarWidget = lazy(() =>
  import("./widgets/CalendarWidget").then((m) => ({
    default: m.CalendarWidget,
  })),
);

const LazyPomodoroWidget = lazy(() =>
  import("./widgets/PomodoroWidget").then((m) => ({
    default: m.PomodoroWidget,
  })),
);

const LazyCountdownWidget = lazy(() =>
  import("./widgets/CountdownWidget").then((m) => ({
    default: m.CountdownWidget,
  })),
);

const LazyScheduleWidget = lazy(() =>
  import("./widgets/ScheduleWidget").then((m) => ({
    default: m.ScheduleWidget,
  })),
);

const GRID_TUPLE: [number, number] = [GRID_SNAP, GRID_SNAP];

function renderWidget(id: WidgetId) {
  switch (id) {
    case "calendar":
      return (
        <Suspense fallback={null}>
          <LazyCalendarWidget />
        </Suspense>
      );
    case "todo":
      return <TodoWidget />;
    case "progress":
      return <ProgressWidget />;
    case "memo":
      return <MemoWidget />;
    case "pomodoro":
      return (
        <Suspense fallback={null}>
          <LazyPomodoroWidget />
        </Suspense>
      );
    case "countdown":
      return (
        <Suspense fallback={null}>
          <LazyCountdownWidget />
        </Suspense>
      );
    case "schedule":
      return (
        <Suspense fallback={null}>
          <LazyScheduleWidget />
        </Suspense>
      );
  }
}

interface RndWidgetSlotProps {
  id: WidgetId;
  fallbackLayout: WidgetLayout;
  viewportW: number;
  viewportH: number;
  layoutLocked: boolean;
  isTop: boolean;
  onActivate: (id: WidgetId) => void;
}

const RndWidgetSlot = memo(function RndWidgetSlot({
  id,
  fallbackLayout,
  viewportW,
  viewportH,
  layoutLocked,
  isTop,
  onActivate,
}: RndWidgetSlotProps) {
  const layout =
    useJournalStore((state) => state.layouts?.[id]) ?? fallbackLayout;
  const updateWidgetLayout = useJournalStore(
    (state) => state.updateWidgetLayout,
  );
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
  const modOverride = useJournalStore((state) => state.typography.modules[id]);
  const calHighlights = useJournalStore((state) =>
    id === "calendar" ? state.typography.calendar : null,
  );
  const openSettingsAt = useDesktopStore((state) => state.openSettingsAt);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const widgetStyle = useMemo(
    () =>
      buildModuleTypographyStyle({
        wallpaperLight,
        target: id,
        global: {
          primary: globalPrimary,
          secondary: globalSecondary,
          accent: globalAccent,
        },
        textShadow,
        override: modOverride,
        calendar: calHighlights,
        surfaceAlpha: layout.opacity,
      }),
    [
      id,
      wallpaperLight,
      globalPrimary,
      globalSecondary,
      globalAccent,
      textShadow,
      modOverride,
      calHighlights,
      layout.opacity,
    ],
  );
  const isCustomColor = hasModuleOverride(modOverride);

  const handleMouseDown = useCallback(() => {
    if (!isTop) {
      onActivate(id);
    }
  }, [id, isTop, onActivate]);

  const handleDragStop = useCallback<RndDragCallback>(
    (_event, data) => {
      updateWidgetLayout(id, { x: data.x, y: data.y });
      recordInteraction(`排版：移动 ${WIDGET_LABELS[id]}`);
    },
    [id, updateWidgetLayout, recordInteraction],
  );

  const handleResizeStop = useCallback<RndResizeCallback>(
    (_event, _dir, ref, _delta, position) => {
      updateWidgetLayout(id, {
        x: position.x,
        y: position.y,
        w: ref.offsetWidth,
        h: ref.offsetHeight,
      });
      recordInteraction(`排版：缩放 ${WIDGET_LABELS[id]}`);
    },
    [id, updateWidgetLayout, recordInteraction],
  );

  if (!layout.visible) return null;

  // Clamp within current viewport so resizing screens never strands a widget offscreen.
  const maxW = Math.max(WIDGET_MIN_SIZE[id].w, viewportW - 16);
  const maxH = Math.max(WIDGET_MIN_SIZE[id].h, viewportH - 16);
  const w = Math.min(layout.w, maxW);
  const h = Math.min(layout.h, maxH);
  const x = Math.max(0, Math.min(layout.x, viewportW - w));
  const y = Math.max(0, Math.min(layout.y, viewportH - h));

  return (
    <Rnd
      bounds="parent"
      dragGrid={GRID_TUPLE}
      resizeGrid={GRID_TUPLE}
      minWidth={WIDGET_MIN_SIZE[id].w}
      minHeight={WIDGET_MIN_SIZE[id].h}
      size={{ width: w, height: h }}
      position={{ x, y }}
      disableDragging={layoutLocked}
      enableResizing={!layoutLocked}
      dragHandleClassName="cozy-rnd-drag-handle"
      style={{
        zIndex: isTop ? 28 : 22,
        pointerEvents: "auto",
      }}
      onMouseDown={handleMouseDown}
      onDragStop={handleDragStop}
      onResizeStop={handleResizeStop}
    >
      <div
        data-cozy-interactive="true"
        data-cozy-guide-target={id}
        className={`relative w-full h-full rounded-[18px] transition-shadow ${
          !layoutLocked
            ? "ring-2 ring-dashed ring-cozy-peach/85 shadow-journal"
            : ""
        }`}
      >
        <div
          className="w-full h-full cozy-widget-surface"
          style={widgetStyle}
        >
          {renderWidget(id)}
        </div>

        {/* Unlocked Edit Controls rendered INSIDE top edge with opaque cream fill to cover card header cleanly */}
        {!layoutLocked && (
          <>
            <div className="absolute top-0 left-0 right-0 h-[42px] z-40 flex items-center justify-between gap-2 px-3 rounded-t-[18px] bg-cozy-paper border-b border-dashed border-cozy-peach/75 text-[11px]">
              <div className="cozy-rnd-drag-handle cursor-move inline-flex items-center gap-1 font-semibold text-cozy-cocoa select-none shrink-0">
                <GripHorizontal className="w-3.5 h-3.5 text-cozy-peach" />
                <span>{WIDGET_LABELS[id]}</span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <label
                  className="inline-flex items-center gap-1 text-cozy-latte"
                  title="调节卡片背景透明度（文字保持 100% 清晰）"
                >
                  <span className="font-display w-8 text-right">
                    {Math.round(layout.opacity * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(layout.opacity * 100)}
                    aria-label={`${WIDGET_LABELS[id]} 背景透明度`}
                    onChange={(e) =>
                      updateWidgetLayout(id, {
                        opacity: Number(e.target.value) / 100,
                      })
                    }
                    className="w-14 accent-[#E8989A] cursor-pointer"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => openSettingsAt("typography", id)}
                  title={`自定义 ${WIDGET_LABELS[id]} 字体颜色`}
                  className="relative inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border text-cozy-cocoa transition-colors"
                >
                  <Palette className="w-3 h-3 text-cozy-peach" />
                  字色
                  {isCustomColor && (
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-cozy-peach"
                      aria-hidden="true"
                    />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateWidgetLayout(id, { visible: false });
                    recordInteraction(`排版：隐藏 ${WIDGET_LABELS[id]}`);
                  }}
                  title={`隐藏 ${WIDGET_LABELS[id]}`}
                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-cozy-beige hover:bg-cozy-coral/15 border border-cozy-border text-cozy-cocoa hover:text-cozy-coral transition-colors"
                >
                  <EyeOff className="w-3 h-3" />
                  隐藏
                </button>
              </div>
            </div>

            {/* Subtle bottom-right resize grip indicator */}
            <svg
              viewBox="0 0 12 12"
              className="pointer-events-none absolute bottom-1.5 right-1.5 z-40 w-3 h-3 text-cozy-peach/85"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M11 5L5 11M11 9L9 11"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </>
        )}
      </div>
    </Rnd>
  );
});

export const WidgetCanvas = memo(function WidgetCanvas() {
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const toggleLayoutLocked = useDesktopStore(
    (state) => state.toggleLayoutLocked,
  );
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const ensureLayouts = useJournalStore((state) => state.ensureLayouts);
  const updateWidgetLayout = useJournalStore(
    (state) => state.updateWidgetLayout,
  );
  const resetLayouts = useJournalStore((state) => state.resetLayouts);
  const flushSave = useJournalStore((state) => state.flushSave);

  // Only re-render shell when visibility set changes.
  const visibilityKey = useJournalStore((state) =>
    ALL_WIDGET_IDS.map((id) =>
      (state.layouts?.[id]?.visible ?? true) ? "1" : "0",
    ).join(""),
  );

  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1920,
    h: typeof window !== "undefined" ? window.innerHeight : 1080,
  }));
  const [activeZId, setActiveZId] = useState<WidgetId>("calendar");
  const focusTimer = useJournalStore((s) => s.pomodoro.timer);
  const showTimer = useJournalStore((s) => s.layouts?.pomodoro.visible);
  useEffect(() => {
    if (showTimer && focusTimer) setActiveZId("pomodoro");
  }, [showTimer, focusTimer]);

  useEffect(() => {
    ensureLayouts(window.innerWidth, window.innerHeight);
    let rafId = 0;
    const onResize = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const w = window.innerWidth;
        const h = window.innerHeight;
        setViewport((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      });
    };
    window.addEventListener("resize", onResize);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, [ensureLayouts]);

  const handleActivate = useCallback((id: WidgetId) => {
    setActiveZId(id);
  }, []);

  const fallbackLayouts = useMemo(
    () => computeDefaultLayouts(viewport.w, viewport.h),
    [viewport.w, viewport.h],
  );
  const storedLayouts = useJournalStore.getState().layouts;
  const hiddenWidgets = ALL_WIDGET_IDS.filter(
    (id) => !(storedLayouts?.[id]?.visible ?? fallbackLayouts[id].visible),
  );

  // Keep visibilityKey referenced cleanly for reactivity on hide/show toggles.
  void visibilityKey;

  return (
    <div
      className={`fixed inset-0 z-20 overflow-hidden ${
        !layoutLocked ? "cozy-edit-grid" : "pointer-events-none"
      }`}
    >
      {/* Left 35% icon safe-zone hint visible only while editing */}
      {!layoutLocked && (
        <div className="pointer-events-none fixed left-4 top-4 bottom-4 w-[calc(35%-24px)] rounded-[22px] border-2 border-dashed border-cozy-peach/50 bg-cozy-paper/15 flex items-center justify-center">
          <span className="px-3 py-1 rounded-full bg-cozy-paper/92 border border-cozy-border text-[11px] font-medium text-cozy-latte shadow-journal-sm">
            左侧 35% 桌面图标保护区（建议留白）
          </span>
        </div>
      )}

      {ALL_WIDGET_IDS.map((id) => (
        <RndWidgetSlot
          key={id}
          id={id}
          fallbackLayout={fallbackLayouts[id]}
          viewportW={viewport.w}
          viewportH={viewport.h}
          layoutLocked={layoutLocked}
          isTop={activeZId === id}
          onActivate={handleActivate}
        />
      ))}

      {/* Edit dock anchored in bottom-left safe zone so it never overlaps bottom-row cards */}
      {!layoutLocked && (
        <div className="pointer-events-auto fixed bottom-5 left-5 max-w-[calc(35%-32px)] z-40 flex flex-col gap-2 px-4 py-3 rounded-[20px] bg-cozy-paper/95 backdrop-blur-sm border-[1.5px] border-cozy-peach/65 shadow-journal text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-cozy-cocoa font-semibold">
              自由排版编辑中（16px 网格吸附）
            </span>
          </div>

          {hiddenWidgets.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {hiddenWidgets.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    updateWidgetLayout(id, { visible: true });
                    recordInteraction(`排版：恢复 ${WIDGET_LABELS[id]}`);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border text-[11px] text-cozy-cocoa transition-colors"
                >
                  <Eye className="w-3 h-3 text-cozy-peach" />
                  显示{WIDGET_LABELS[id]}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                resetLayouts(window.innerWidth, window.innerHeight);
                recordInteraction("排版：已重置默认位置");
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-cozy-beige hover:bg-cozy-sakura/70 border border-cozy-border text-[11px] font-medium text-cozy-cocoa transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              重置默认
            </button>

            <button
              type="button"
              onClick={() => {
                void flushSave();
                void toggleLayoutLocked(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-colors"
            >
              <Lock className="w-3 h-3" />
              锁定并保存
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
