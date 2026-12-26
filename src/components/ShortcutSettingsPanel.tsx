import { memo, useEffect, useState } from "react";
import { AlertTriangle, Keyboard, RotateCcw } from "lucide-react";
import { useDesktopStore } from "../stores/desktopStore";
import {
  useJournalStore,
  type ShortcutActionId,
} from "../stores/journalStore";

const SHORTCUT_ITEMS: ReadonlyArray<{
  id: ShortcutActionId;
  label: string;
}> = [
  { id: "quickCapture", label: "快速记录弹窗" },
  { id: "newMemo", label: "快捷新建便签" },
  { id: "newTodo", label: "快捷添加待办" },
  { id: "toggleFocus", label: "开始/暂停番茄钟" },
  { id: "toggleHideWidgets", label: "隐私隐藏/显示全部组件" },
  { id: "toggleClickThrough", label: "切换鼠标穿透" },
];

function formatKeyEvent(event: KeyboardEvent): string | null {
  const key = event.key;
  if (
    key === "Control" ||
    key === "Alt" ||
    key === "Shift" ||
    key === "Meta"
  ) {
    return null;
  }
  const mods: string[] = [];
  if (event.ctrlKey) mods.push("Ctrl");
  if (event.altKey) mods.push("Alt");
  if (event.shiftKey) mods.push("Shift");
  if (event.metaKey) mods.push("Super");
  if (mods.length === 0) return null;

  let mainKey = key;
  if (key === " ") mainKey = "Space";
  else if (key.length === 1) mainKey = key.toUpperCase();
  return `${mods.join("+")}+${mainKey}`;
}

export const ShortcutSettingsPanel = memo(function ShortcutSettingsPanel({
  onFeedback,
}: {
  onFeedback: (fb: { kind: "ok" | "err"; text: string }) => void;
}) {
  const isTauri = useDesktopStore((state) => state.isTauri);
  const shortcutConflicts = useDesktopStore((state) => state.shortcutConflicts);
  const syncShortcuts = useDesktopStore((state) => state.syncShortcuts);

  const shortcuts = useJournalStore((state) => state.shortcuts);
  const updateShortcuts = useJournalStore((state) => state.updateShortcuts);
  const setShortcutBinding = useJournalStore(
    (state) => state.setShortcutBinding,
  );
  const resetShortcuts = useJournalStore((state) => state.resetShortcuts);

  const [recordingId, setRecordingId] = useState<ShortcutActionId | null>(null);

  useEffect(() => {
    if (!recordingId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();

      if (event.key === "Escape") {
        setRecordingId(null);
        return;
      }
      if (event.key === "Backspace" || event.key === "Delete") {
        setShortcutBinding(recordingId, "");
        setRecordingId(null);
        return;
      }

      const combo = formatKeyEvent(event);
      if (!combo) return;
      setShortcutBinding(recordingId, combo);
      setRecordingId(null);

      if (isTauri) {
        const latest = useJournalStore.getState().shortcuts;
        void syncShortcuts({
          enabled: latest.enabled,
          bindings: { ...latest.bindings, [recordingId]: combo },
        }).then((res) => {
          if (res.conflicts.length > 0) {
            onFeedback({
              kind: "err",
              text: `检测到快捷键冲突：${res.conflicts[0].shortcut}（${res.conflicts[0].reason}）`,
            });
          } else {
            onFeedback({ kind: "ok", text: `已绑定快捷键：${combo}` });
          }
        });
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recordingId, setShortcutBinding, isTauri, syncShortcuts, onFeedback]);

  const conflictMap = new Map(shortcutConflicts.map((c) => [c.action, c]));

  const handleToggleEnabled = () => {
    const nextEnabled = !shortcuts.enabled;
    updateShortcuts({ enabled: nextEnabled });
    if (isTauri) {
      void syncShortcuts({
        enabled: nextEnabled,
        bindings: shortcuts.bindings,
      });
    }
  };

  const handleResetDefaults = () => {
    resetShortcuts();
    if (isTauri) {
      const latest = useJournalStore.getState().shortcuts;
      void syncShortcuts(latest).then((res) => {
        if (res.conflicts.length > 0) {
          onFeedback({
            kind: "err",
            text: `部分默认快捷键已被占用：${res.conflicts.map((c) => c.shortcut).join("、")}`,
          });
        } else {
          onFeedback({ kind: "ok", text: "已恢复全部默认全局快捷键" });
        }
      });
    }
  };

  return (
    <section className="space-y-2 border-t border-cozy-border/70 pt-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
          <Keyboard className="w-3.5 h-3.5 text-cozy-peach" />
          全局快捷键（支持冲突检测与自定义绑定）
        </h3>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleToggleEnabled}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold border transition-colors ${
              shortcuts.enabled
                ? "bg-cozy-mint border-cozy-mint-border text-cozy-cocoa"
                : "bg-cozy-paper border-cozy-border text-cozy-latte"
            }`}
          >
            {shortcuts.enabled ? "已启用" : "已停用"}
          </button>
          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/55 border border-cozy-border text-[10px] text-cozy-cocoa"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            恢复默认
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-cozy-beige/45 border border-cozy-border p-2.5">
        {SHORTCUT_ITEMS.map((item) => {
          const isRecording = recordingId === item.id;
          const binding = shortcuts.bindings[item.id] ?? "";
          const conflict = conflictMap.get(item.id);
          return (
            <div
              key={item.id}
              className={`flex flex-col gap-0.5 px-2 py-1.5 rounded-lg border text-[11px] bg-cozy-paper ${
                conflict ? "border-cozy-coral/60" : "border-cozy-border/80"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-cozy-cocoa font-medium truncate">
                  {item.label}
                </span>
                <button
                  type="button"
                  disabled={!shortcuts.enabled}
                  onClick={() => setRecordingId(isRecording ? null : item.id)}
                  title="点击后按下组合键；ESC 取消，Backspace 清空"
                  className={`px-2 py-0.5 rounded-md font-display text-[10px] border shrink-0 transition-colors disabled:opacity-50 ${
                    isRecording
                      ? "bg-cozy-peach text-cozy-paper border-cozy-peach animate-pulse"
                      : "bg-cozy-beige hover:bg-cozy-sakura/55 text-cozy-cocoa border-cozy-border"
                  }`}
                >
                  {isRecording ? "请按键..." : binding || "未设置"}
                </button>
              </div>
              {conflict && (
                <span className="inline-flex items-center gap-1 text-[9px] text-cozy-coral truncate">
                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                  {conflict.reason}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
});
