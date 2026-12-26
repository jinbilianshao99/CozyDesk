import { memo, useCallback, useEffect, useState } from "react";
import {
  ArchiveRestore,
  Download,
  FolderOpen,
  History,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import {
  createHistoryBackup,
  listHistoryBackups,
  pickBackupFolder,
  previewHistoryBackup,
  type HistoryBackupEntry,
} from "../lib/desktopBridge";
import { useDesktopStore } from "../stores/desktopStore";
import {
  TRASH_RETENTION_MS,
  useJournalStore,
  type JournalStoreData,
  type TrashKind,
} from "../stores/journalStore";

const KIND_LABELS: Record<TrashKind, string> = {
  todo: "待办",
  memo: "便签",
  plan: "计划",
  countdown: "倒数日",
  schedule: "日程",
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function daysLeft(deletedAt: number): number {
  const remaining = TRASH_RETENTION_MS - (Date.now() - deletedAt);
  return Math.max(1, Math.ceil(remaining / 86_400_000));
}

export const DataSafetyPanel = memo(function DataSafetyPanel({
  busy,
  onFeedback,
  onPreview,
  onExport,
  onImport,
  onUndoImport,
}: {
  busy: boolean;
  onFeedback: (fb: { kind: "ok" | "err"; text: string }) => void;
  onPreview: (data: JournalStoreData) => void;
  onExport: () => void;
  onImport: () => void;
  onUndoImport: () => void;
}) {
  const isTauri = useDesktopStore((state) => state.isTauri);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const trash = useJournalStore((state) => state.trash);
  const restoreFromTrash = useJournalStore((state) => state.restoreFromTrash);
  const deleteTrashItem = useJournalStore((state) => state.deleteTrashItem);
  const emptyTrash = useJournalStore((state) => state.emptyTrash);
  const warning = useJournalStore((state) => state.backupWarning);
  const backupConfig = useJournalStore((state) => state.backupConfig);
  const updateBackupConfig = useJournalStore(
    (state) => state.updateBackupConfig,
  );
  const flushSave = useJournalStore((state) => state.flushSave);
  const exportCurrentData = useJournalStore((state) => state.exportCurrentData);

  const [history, setHistory] = useState<HistoryBackupEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const refreshHistory = useCallback(async () => {
    if (!isTauri) return;
    setLoadingHistory(true);
    try {
      setHistory(await listHistoryBackups());
    } catch (error) {
      onFeedback({ kind: "err", text: `读取历史备份失败：${String(error)}` });
    } finally {
      setLoadingHistory(false);
    }
  }, [isTauri, onFeedback]);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const handleCreateSnapshot = async () => {
    if (!isTauri) return;
    setLoadingHistory(true);
    try {
      await flushSave();
      if (useJournalStore.getState().saveStatus === "error") {
        onFeedback({ kind: "err", text: "手账写入失败，请先重试保存" });
        return;
      }
      const updated = await createHistoryBackup(exportCurrentData());
      useJournalStore.setState({backupWarning: null});
      setHistory(updated);
      onFeedback({ kind: "ok", text: "已创建今日手动恢复点" });
      recordInteraction("数据安全：创建今日恢复点");
    } catch (error) {
      useJournalStore.setState({backupWarning: String(error)});
      await refreshHistory();
      onFeedback({ kind: "err", text: "备份未全部完成" });
    } finally {
      setLoadingHistory(false);
    }
  };

  const handlePreviewHistory = async (fileName: string) => {
    try {
      const data = await previewHistoryBackup<JournalStoreData>(fileName);
      onPreview(data);
    } catch (error) {
      onFeedback({ kind: "err", text: `读取历史备份失败：${String(error)}` });
    }
  };

  const handlePickFolder = async () => {
    try {
      const folder = await pickBackupFolder();
      if (!folder) return;
      updateBackupConfig({ customDir: folder });
      onFeedback({ kind: "ok", text: `已设置每日自动镜像目录：${folder}` });
      recordInteraction("数据安全：设置备份目录");
    } catch (error) {
      onFeedback({ kind: "err", text: `选择文件夹失败：${String(error)}` });
    }
  };

  return (
    <div className="space-y-3">
      {warning && <div role="alert" className="break-all text-xs text-cozy-coral">
        {warning} 请检查磁盘和备份目录，再点击「立即备份」重试。
      </div>}
      <p className="text-xs text-cozy-latte">每日首次保存时自动备份。「立即备份」会更新当天的恢复点，并同步到已选目录。</p>
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
            <History className="w-3.5 h-3.5 text-cozy-peach" />
            每日自动历史备份（保留最近 30 份）
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!isTauri || loadingHistory}
              onClick={() => void refreshHistory()}
              aria-label="刷新历史备份"
              className="w-6 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/55 border border-cozy-border flex items-center justify-center text-cozy-latte hover:text-cozy-cocoa disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${loadingHistory ? "animate-spin" : ""}`}
              />
            </button>
            <button
              type="button"
              disabled={!isTauri || loadingHistory || busy}
              onClick={() => void handleCreateSnapshot()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold disabled:bg-cozy-beige disabled:text-cozy-latte"
            >
              <ShieldCheck className="w-3 h-3" />
              立即备份
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-2.5 max-h-[168px] overflow-y-auto space-y-1.5">
          {!isTauri ? (
            <div className="py-4 text-center text-[11px] text-cozy-latte">
              请在桌面客户端中查看本地历史备份（浏览器预览模式仅保存在 localStorage）。
            </div>
          ) : history.length === 0 ? (
            <div className="py-4 text-center text-[11px] text-cozy-latte">
              暂无历史快照，点击右上角「立即备份」可创建今天的恢复点。
            </div>
          ) : (
            history.map((entry) => (
              <div
                key={entry.fileName}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-cozy-paper border border-cozy-border/80 text-[11px]"
              >
                <div className="min-w-0">
                  <div className="font-display font-semibold text-cozy-cocoa">
                    {entry.date}
                  </div>
                  <div className="text-[10px] text-cozy-latte">
                    待办 {entry.todoCount} · 便签 {entry.memoCount} · 计划{" "}
                    {entry.planCount} · {formatBytes(entry.sizeBytes)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handlePreviewHistory(entry.fileName)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border text-[11px] font-medium text-cozy-cocoa shrink-0"
                >
                  <ArchiveRestore className="w-3 h-3 text-cozy-peach" />
                  预览并恢复
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Custom Mirror Folder + External Export/Import */}
      <section className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-[11px]">
            <span className="font-semibold text-cozy-cocoa">
              外部备份镜像目录：
            </span>
            <span className="text-cozy-latte break-all">
              {backupConfig.customDir ?? "未设置（仅保存到 %APPDATA%\\CozyDesk\\history）"}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {backupConfig.customDir && (
              <button
                type="button"
                onClick={() => {
                  updateBackupConfig({ customDir: null });
                  onFeedback({ kind: "ok", text: "已清除外部镜像目录" });
                }}
                className="px-2 py-1 rounded-lg border border-cozy-border bg-cozy-paper text-[10px] text-cozy-latte hover:text-cozy-coral"
              >
                清除
              </button>
            )}
            <button
              type="button"
              disabled={!isTauri || busy}
              onClick={() => void handlePickFolder()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/45 border border-cozy-border text-[11px] font-medium text-cozy-cocoa disabled:bg-cozy-beige disabled:text-cozy-latte"
            >
              <FolderOpen className="w-3 h-3 text-cozy-sky" />
              选择文件夹
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-cozy-border/60">
          <button
            type="button"
            disabled={busy}
            onClick={onExport}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cozy-paper hover:bg-cozy-sakura/45 border border-cozy-border text-[11px] font-medium text-cozy-cocoa disabled:opacity-55"
          >
            <Download className="w-3.5 h-3.5 text-cozy-sky" />
            导出 JSON 备份
          </button>
          <button
            type="button"
            disabled={busy || !isTauri}
            onClick={onImport}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cozy-paper hover:bg-cozy-sakura/45 border border-cozy-border text-[11px] font-medium text-cozy-cocoa disabled:bg-cozy-beige disabled:text-cozy-latte"
          >
            <Upload className="w-3.5 h-3.5 text-cozy-peach" />
            导入 JSON 恢复
          </button>
          <button
            type="button"
            disabled={busy || !isTauri}
            onClick={onUndoImport}
            className="inline-flex items-center gap-1 rounded-xl border border-cozy-border bg-cozy-paper px-2.5 py-1.5 text-[11px] text-cozy-cocoa hover:bg-cozy-sakura/45 disabled:bg-cozy-beige disabled:text-cozy-latte"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            恢复导入前的数据
          </button>
        </div>
      </section>

      {/* Trash (30-day retention) */}
      <section className="space-y-2 border-t border-cozy-border/70 pt-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
            <Trash2 className="w-3.5 h-3.5 text-cozy-coral" />
            回收站（{trash.length} 项 · 30 天后自动清理）
          </h3>
          {trash.length > 0 && (
            <button
              type="button"
              onClick={() => {
                emptyTrash();
                onFeedback({
                  kind: "ok",
                  text: "已清空回收站（可按 Ctrl+Z 撤销）",
                });
                recordInteraction("数据安全：清空回收站");
              }}
              className="px-2 py-0.5 rounded-lg bg-cozy-coral/10 hover:bg-cozy-coral/20 border border-cozy-coral/35 text-[10px] font-medium text-cozy-coral"
            >
              清空回收站
            </button>
          )}
        </div>

        <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-2.5 max-h-[168px] overflow-y-auto space-y-1.5">
          {trash.length === 0 ? (
            <div className="py-4 text-center text-[11px] text-cozy-latte">
              回收站空空的，误删的待办、便签、计划和倒数日都会暂存在这里。
            </div>
          ) : (
            trash.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-cozy-paper border border-cozy-border/80 text-[11px]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="px-1.5 py-0.5 rounded-md bg-cozy-sakura/60 border border-cozy-peach/40 text-[10px] font-semibold text-cozy-cocoa shrink-0">
                    {KIND_LABELS[item.kind]}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-medium text-cozy-cocoa">
                      {item.title}
                    </div>
                    <div className="text-[10px] text-cozy-latte">
                      约 {daysLeft(item.deletedAt)} 天后自动清理
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (restoreFromTrash(item.id)) {
                        onFeedback({
                          kind: "ok",
                          text: `已恢复「${item.title}」`,
                        });
                        recordInteraction(`回收站：恢复 ${item.title}`);
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-cozy-mint border border-cozy-mint-border text-[10px] font-medium text-cozy-cocoa hover:brightness-95"
                  >
                    恢复
                  </button>
                  <button
                    type="button"
                    aria-label={`彻底删除 ${item.title}`}
                    onClick={() => {
                      deleteTrashItem(item.id);
                      recordInteraction(`回收站：彻底删除 ${item.title}`);
                    }}
                    className="px-1.5 py-1 rounded-lg bg-cozy-paper hover:bg-cozy-coral/15 border border-cozy-border text-cozy-latte hover:text-cozy-coral"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
});
