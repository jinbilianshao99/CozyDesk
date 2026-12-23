import { useEffect, useState } from "react";
import { Rnd } from "react-rnd";
import { Eye, EyeOff, GripHorizontal, Lock, RotateCcw } from "lucide-react";
import { CalendarWidget } from "./widgets/CalendarWidget";
import { CountdownWidget } from "./widgets/CountdownWidget";
import { MemoWidget } from "./widgets/MemoWidget";
import { PomodoroWidget } from "./widgets/PomodoroWidget";
import { ProgressWidget } from "./widgets/ProgressWidget";
import { TodoWidget } from "./widgets/TodoWidget";
import { useDesktopStore } from "../stores/desktopStore";
import {
  ALL_WIDGET_IDS,
  GRID_SNAP,
  WIDGET_LABELS,
  WIDGET_MIN_SIZE,
  computeDefaultLayouts,
  useJournalStore,
  type WidgetId,
} from "../stores/journalStore";

function renderWidget(id: WidgetId) {
  switch (id) {
    case "calendar":
      return <CalendarWidget />;
    case "todo":
      return <TodoWidget />;
    case "progress":
      return <ProgressWidget />;
    case "memo":
      return <MemoWidget />;
    case "pomodoro":
      return <PomodoroWidget />;
    case "countdown":
      return <CountdownWidget />;
  }
}

export function WidgetCanvas() {
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const toggleLayoutLocked = useDesktopStore(
    (state) => state.toggleLayoutLocked,
  );
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const layouts = useJournalStore((state) => state.layouts);
  const ensureLayouts = useJournalStore((state) => state.ensureLayouts);
  const updateWidgetLayout = useJournalStore(
    (state) => state.updateWidgetLayout,
  );
  const resetLayouts = useJournalStore((state) => state.resetLayouts);
  const flushSave = useJournalStore((state) => state.flushSave);

  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1920,
    h: typeof window !== "undefined" ? window.innerHeight : 1080,
  }));
  const [activeZId, setActiveZId] = useState<WidgetId>("calendar");

  useEffect(() => {
    ensureLayouts(window.innerWidth, window.innerHeight);
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [ensureLayouts]);

  const effectiveLayouts =
    layouts ?? computeDefaultLayouts(viewport.w, viewport.h);

  const hiddenWidgets = ALL_WIDGET_IDS.filter(
    (id) => !effectiveLayouts[id].visible,
  );

  return (
    <div
      className={`fixed inset-0 z-20 overflow-hidden ${
        !layoutLocked ? "cozy-edit-grid" : "pointer-events-none"
      }`}
    >
      {/* Left 35% icon safe-zone hint visible only while editing */}
      {!layoutLocked && (
        <div className="pointer-events-none fixed left-4 top-4 bottom-4 w-[calc(35%-24px)] rounded-[22px] border-2 border-dashed border-cozy-peach/50 bg-cozy-paper/15 flex items-end justify-center pb-5">
          <span className="px-3 py-1 rounded-full bg-cozy-paper/92 border border-cozy-border text-[11px] font-medium text-cozy-latte shadow-journal-sm">
            左侧 35% 桌面图标保护区（建议留白）
          </span>
        </div>
      )}

      {ALL_WIDGET_IDS.map((id) => {
        const raw = effectiveLayouts[id];
        if (!raw.visible) return null;

        // Clamp within current viewport so resizing screens never strands a widget offscreen.
        const maxW = Math.max(WIDGET_MIN_SIZE[id].w, viewport.w - 16);
        const maxH = Math.max(WIDGET_MIN_SIZE[id].h, viewport.h - 16);
        const w = Math.min(raw.w, maxW);
        const h = Math.min(raw.h, maxH);
        const x = Math.max(0, Math.min(raw.x, viewport.w - w));
        const y = Math.max(0, Math.min(raw.y, viewport.h - h));
        const isTop = activeZId === id;

        return (
          <Rnd
            key={id}
            bounds="parent"
            dragGrid={[GRID_SNAP, GRID_SNAP]}
            resizeGrid={[GRID_SNAP, GRID_SNAP]}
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
            onMouseDown={() => setActiveZId(id)}
            onDragStop={(_event, data) => {
              updateWidgetLayout(id, { x: data.x, y: data.y });
              recordInteraction(`排版：移动 ${WIDGET_LABELS[id]}`);
            }}
            onResizeStop={(_event, _dir, ref, _delta, position) => {
              updateWidgetLayout(id, {
                x: position.x,
                y: position.y,
                w: ref.offsetWidth,
                h: ref.offsetHeight,
              });
              recordInteraction(`排版：缩放 ${WIDGET_LABELS[id]}`);
            }}
          >
            <div
              className={`relative w-full h-full rounded-[20px] transition-shadow ${
                !layoutLocked
                  ? "ring-2 ring-dashed ring-cozy-peach/80 shadow-journal"
                  : ""
              }`}
              style={{ opacity: raw.opacity }}
            >
              {/* Unlocked Edit Controls Floating Bar */}
              {!layoutLocked && (
                <div className="absolute -top-8 left-0 right-0 z-40 flex items-center justify-between gap-2 px-2 py-1 rounded-xl bg-cozy-paper/95 border border-cozy-peach/65 shadow-journal-sm text-[10px]">
                  <div className="cozy-rnd-drag-handle cursor-move inline-flex items-center gap-1 font-semibold text-cozy-cocoa select-none shrink-0">
                    <GripHorizontal className="w-3.5 h-3.5 text-cozy-peach" />
                    <span>{WIDGET_LABELS[id]}</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="inline-flex items-center gap-1 text-cozy-latte">
                      <span>{Math.round(raw.opacity * 100)}%</span>
                      <input
                        type="range"
                        min={35}
                        max={100}
                        step={5}
                        value={Math.round(raw.opacity * 100)}
                        aria-label={`${WIDGET_LABELS[id]} 透明度`}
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
                      onClick={() => {
                        updateWidgetLayout(id, { visible: false });
                        recordInteraction(`排版：隐藏 ${WIDGET_LABELS[id]}`);
                      }}
                      title={`隐藏 ${WIDGET_LABELS[id]}`}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-cozy-beige hover:bg-cozy-coral/15 text-cozy-latte hover:text-cozy-coral transition-colors"
                    >
                      <EyeOff className="w-3 h-3" />
                      隐藏
                    </button>
                  </div>
                </div>
              )}

              <div className="w-full h-full">{renderWidget(id)}</div>
            </div>
          </Rnd>
        );
      })}

      {/* Floating Bottom Edit Dock when layout is unlocked */}
      {!layoutLocked && (
        <div className="pointer-events-auto fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center gap-2 px-4 py-2 rounded-full bg-cozy-paper/95 border-[1.5px] border-cozy-peach/65 shadow-journal text-xs">
          <span className="text-cozy-cocoa font-medium">
            自由排版编辑中（16px 网格吸附）
          </span>

          {hiddenWidgets.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                updateWidgetLayout(id, { visible: true });
                recordInteraction(`排版：恢复 ${WIDGET_LABELS[id]}`);
              }}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border text-[11px] text-cozy-cocoa"
            >
              <Eye className="w-3 h-3 text-cozy-peach" />
              显示{WIDGET_LABELS[id]}
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              resetLayouts(window.innerWidth, window.innerHeight);
              recordInteraction("排版：已重置默认位置");
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-cozy-beige hover:bg-cozy-sakura/70 border border-cozy-border text-[11px] font-medium text-cozy-cocoa transition-colors"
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
            className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-colors"
          >
            <Lock className="w-3 h-3" />
            锁定并保存
          </button>
        </div>
      )}
    </div>
  );
}
