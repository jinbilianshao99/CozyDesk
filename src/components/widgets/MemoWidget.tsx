import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Columns2, NotebookPen, Plus, Trash2 } from "lucide-react";
import { JournalCard } from "../JournalCard";
import { SnowflakeSticker } from "../HandDrawnStickers";
import { useDesktopStore } from "../../stores/desktopStore";
import {
  registerDraftFlusher,
  useJournalStore,
  type MemoNote,
  type MemoPaperTheme,
} from "../../stores/journalStore";

const MEMO_TYPING_SYNC_MS = 180;

const THEME_META: Record<
  MemoPaperTheme,
  {
    label: string;
    paperClass: string;
    borderClass: string;
    swatchClass: string;
    tapeClass: string;
  }
> = {
  cream: {
    label: "奶油白",
    paperClass: "bg-cozy-paper",
    borderClass: "border-cozy-border",
    swatchClass: "bg-cozy-paper border-cozy-border",
    tapeClass: "bg-cozy-star/45",
  },
  sakura: {
    label: "樱花粉",
    paperClass: "bg-cozy-sakura-paper",
    borderClass: "border-cozy-sakura-border",
    swatchClass: "bg-cozy-sakura border-cozy-peach/60",
    tapeClass: "bg-cozy-sakura/90",
  },
  mint: {
    label: "薄荷绿",
    paperClass: "bg-cozy-mint",
    borderClass: "border-cozy-mint-border",
    swatchClass: "bg-[#D8EDE0] border-cozy-sage",
    tapeClass: "bg-cozy-mint-border/80",
  },
};

const THEME_LIST: ReadonlyArray<MemoPaperTheme> = ["cream", "sakura", "mint"];

const StickyNotePane = memo(function StickyNotePane({
  note,
  canDelete,
  compact,
  onUpdate,
  onDelete,
  onBlurFlush,
}: {
  note: MemoNote;
  canDelete: boolean;
  compact: boolean;
  onUpdate: (
    id: string,
    patch: Partial<Pick<MemoNote, "title" | "content" | "theme">>,
  ) => void;
  onDelete: (id: string) => void;
  onBlurFlush: () => void;
}) {
  const theme = THEME_META[note.theme];
  const [draftTitle, setDraftTitle] = useState(note.title);
  const [draftContent, setDraftContent] = useState(note.content);

  const pendingPatchRef = useRef<Partial<Pick<MemoNote, "title" | "content">> | null>(
    null,
  );
  const syncTimerRef = useRef<number | null>(null);
  const lastSyncedTitleRef = useRef(note.title);
  const lastSyncedContentRef = useRef(note.content);
  const latestRef = useRef({ id: note.id, onUpdate });
  latestRef.current = { id: note.id, onUpdate };

  const flushDraft = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    const pending = pendingPatchRef.current;
    if (!pending) return;
    pendingPatchRef.current = null;
    if (pending.title !== undefined) {
      lastSyncedTitleRef.current = pending.title;
    }
    if (pending.content !== undefined) {
      lastSyncedContentRef.current = pending.content;
    }
    latestRef.current.onUpdate(latestRef.current.id, pending);
  }, []);

  const scheduleDraftSync = useCallback(
    (patch: Partial<Pick<MemoNote, "title" | "content">>) => {
      pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        flushDraft();
      }, MEMO_TYPING_SYNC_MS);
    },
    [flushDraft],
  );

  // Reflect external store changes (e.g. undo/redo or JSON backup restore) when no local edit is pending.
  useEffect(() => {
    if (
      note.title !== lastSyncedTitleRef.current &&
      pendingPatchRef.current?.title === undefined
    ) {
      lastSyncedTitleRef.current = note.title;
      setDraftTitle(note.title);
    }
  }, [note.title]);

  useEffect(() => {
    if (
      note.content !== lastSyncedContentRef.current &&
      pendingPatchRef.current?.content === undefined
    ) {
      lastSyncedContentRef.current = note.content;
      setDraftContent(note.content);
    }
  }, [note.content]);

  useEffect(() => {
    const unregister = registerDraftFlusher(flushDraft);
    return () => {
      unregister();
      flushDraft();
    };
  }, [flushDraft]);

  const handleFieldBlur = () => {
    flushDraft();
    onBlurFlush();
  };

  return (
    <div
      className={`relative flex flex-col min-h-0 flex-1 rounded-2xl border-[1.5px] p-2.5 pt-3 transition-colors ${theme.paperClass} ${theme.borderClass}`}
    >
      {/* Mini note washi tape */}
      <div
        className={`pointer-events-none absolute -top-1.5 left-1/2 -translate-x-1/2 w-14 h-3 rounded-[3px] border border-cozy-border/80 shadow-[0_2px_4px_rgba(138,102,82,0.08)] cozy-washi-pattern ${theme.tapeClass}`}
        aria-hidden="true"
      />

      {/* Note Title + Controls */}
      <div className="flex items-center justify-between gap-1.5 mb-1.5 shrink-0">
        <input
          type="text"
          maxLength={20}
          value={draftTitle}
          onChange={(e) => {
            const nextTitle = e.target.value;
            setDraftTitle(nextTitle);
            scheduleDraftSync({ title: nextTitle });
          }}
          onBlur={handleFieldBlur}
          aria-label="便签标题"
          placeholder="便签标题..."
          className="flex-1 min-w-0 bg-transparent text-xs font-semibold text-cozy-cocoa placeholder:text-cozy-latte/75 focus:outline-none border-b border-transparent focus:border-cozy-peach/60 pb-0.5 select-text"
        />

        <div className="flex items-center gap-1.5 shrink-0">
          {THEME_LIST.map((themeId) => (
            <button
              key={themeId}
              type="button"
              onClick={() => onUpdate(note.id, { theme: themeId })}
              title={`切换为${THEME_META[themeId].label}`}
              aria-label={`切换为${THEME_META[themeId].label}`}
              className={`w-4 h-4 rounded-full border transition-all ${THEME_META[themeId].swatchClass} ${
                note.theme === themeId
                  ? "ring-2 ring-cozy-peach ring-offset-1 ring-offset-cozy-paper"
                  : "opacity-80 hover:opacity-100"
              }`}
            />
          ))}
          {canDelete && (
            <button
              type="button"
              onClick={() => {
                if (syncTimerRef.current !== null) {
                  window.clearTimeout(syncTimerRef.current);
                  syncTimerRef.current = null;
                }
                pendingPatchRef.current = null;
                onDelete(note.id);
              }}
              aria-label="删除便签"
              className="ml-0.5 w-4 h-4 rounded-md hover:bg-cozy-coral/15 text-cozy-latte hover:text-cozy-coral flex items-center justify-center"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Editable Content */}
      <textarea
        value={draftContent}
        onChange={(e) => {
          const nextContent = e.target.value;
          setDraftContent(nextContent);
          scheduleDraftSync({ content: nextContent });
        }}
        onBlur={handleFieldBlur}
        aria-label="便签正文"
        placeholder="单击这里写下你的小想法..."
        className={`flex-1 min-h-[72px] w-full resize-none bg-transparent cozy-lined-paper text-xs text-cozy-cocoa placeholder:text-cozy-latte/70 focus:outline-none select-text ${
          compact ? "pr-0.5" : "pr-1"
        }`}
      />
    </div>
  );
});

export const MemoWidget = memo(function MemoWidget() {
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);
  const memos = useJournalStore((state) => state.memos);
  const activeMemoId = useJournalStore((state) => state.activeMemoId);
  const addMemo = useJournalStore((state) => state.addMemo);
  const updateMemo = useJournalStore((state) => state.updateMemo);
  const deleteMemo = useJournalStore((state) => state.deleteMemo);
  const setActiveMemoId = useJournalStore((state) => state.setActiveMemoId);
  const flushSave = useJournalStore((state) => state.flushSave);

  const [sideBySide, setSideBySide] = useState(false);

  const handleDeleteMemo = useCallback(
    (id: string) => {
      deleteMemo(id);
      recordInteraction("备忘录：删除便利贴");
    },
    [deleteMemo, recordInteraction],
  );

  const handleBlurFlush = useCallback(() => {
    void flushSave();
  }, [flushSave]);

  const activeMemo = memos.find((m) => m.id === activeMemoId) ?? memos[0];
  const activeTheme = THEME_META[activeMemo?.theme ?? "cream"];

  // In side-by-side mode show active memo plus the next sibling memo.
  const displayedMemos =
    sideBySide && memos.length >= 2
      ? (() => {
          const idx = memos.findIndex((m) => m.id === activeMemo.id);
          const secondIdx = (idx + 1) % memos.length;
          return [memos[idx], memos[secondIdx]];
        })()
      : [activeMemo];

  return (
    <JournalCard
      title="便利贴备忘"
      icon={NotebookPen}
      accent="sage"
      layoutLocked={layoutLocked}
      delay={0.11}
      tapeColorClass={activeTheme.tapeClass}
      cornerSticker={<SnowflakeSticker className="w-10 h-10 rotate-[10deg]" />}
      bodyClassName="p-3 gap-2"
      headerRight={
        <div className="flex items-center gap-1">
          {memos.length >= 2 && (
            <button
              type="button"
              onClick={() => setSideBySide((v) => !v)}
              title={sideBySide ? "切换为单张视图" : "切换为并排对比"}
              className={`inline-flex items-center gap-1 px-1.5 h-6 rounded-lg border text-[11px] font-medium transition-colors ${
                sideBySide
                  ? "bg-cozy-peach text-cozy-paper border-cozy-peach"
                  : "bg-cozy-paper hover:bg-cozy-beige text-cozy-cocoa border-cozy-border"
              }`}
            >
              <Columns2 className="w-3 h-3" />
              {sideBySide ? "并排" : "单张"}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              const nextTheme: MemoPaperTheme =
                THEME_LIST[memos.length % THEME_LIST.length];
              addMemo(nextTheme);
              recordInteraction("备忘录：新建便利贴");
            }}
            className="inline-flex items-center gap-0.5 px-2 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-mint border border-cozy-border text-[11px] font-medium text-cozy-cocoa transition-colors"
          >
            <Plus className="w-3 h-3" />
            便签
          </button>
        </div>
      }
    >
      {/* Note Switcher Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 shrink-0">
        {memos.map((memo) => {
          const isCurrent = memo.id === activeMemo.id;
          return (
            <button
              key={memo.id}
              type="button"
              onClick={() => setActiveMemoId(memo.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border shrink-0 transition-colors ${
                isCurrent
                  ? "bg-cozy-sakura/70 border-cozy-peach text-cozy-cocoa shadow-sm"
                  : "bg-cozy-beige/55 border-cozy-border/75 text-cozy-latte hover:text-cozy-cocoa"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full border ${THEME_META[memo.theme].swatchClass}`}
              />
              <span className="max-w-[84px] truncate">
                {memo.title.trim() || "无标题"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Single or Side-by-Side Sticky Note Area */}
      <div
        className={`flex-1 min-h-0 flex gap-2.5 pt-1.5 ${
          displayedMemos.length === 2 ? "flex-row" : "flex-col"
        }`}
      >
        {displayedMemos.map((note) => (
          <StickyNotePane
            key={note.id}
            note={note}
            canDelete={memos.length > 1}
            compact={displayedMemos.length === 2}
            onUpdate={updateMemo}
            onDelete={handleDeleteMemo}
            onBlurFlush={handleBlurFlush}
          />
        ))}
      </div>

      <div className="text-[10px] text-cozy-latte/90 px-0.5 shrink-0 flex items-center justify-between">
        <span>单击直接编辑 · 失焦自动保存</span>
        <span>共 {memos.length} 张便签</span>
      </div>
    </JournalCard>
  );
});
