import { memo } from "react";
import {
  ArrowUpCircle,
  BookOpen,
  CheckCircle2,
  CloudOff,
  Eye,
  EyeOff,
  Layers,
  Loader2,
  Lock,
  PauseCircle,
  Plus,
  Redo2,
  Search,
  Settings,
  Sparkles,
  Undo2,
  Unlock,
} from "lucide-react";
import { useDesktopStore } from "../stores/desktopStore";
import { useJournalStore } from "../stores/journalStore";

export const ModeIndicatorBar = memo(function ModeIndicatorBar({ openJournal }: { openJournal: () => void }) {
  const appVersion = useDesktopStore((state) => state.appVersion);
  const clickThrough = useDesktopStore((state) => state.clickThrough);
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const particlesEnabled = useDesktopStore((state) => state.particlesEnabled);
  const isFullscreenPaused = useDesktopStore(
    (state) => state.isFullscreenPaused,
  );
  const isTauri = useDesktopStore((state) => state.isTauri);
  const isSyncing = useDesktopStore((state) => state.isSyncing);
  const errorMessage = useDesktopStore((state) => state.errorMessage);
  const lastActionText = useDesktopStore((state) => state.lastActionText);
  const updateStatus = useDesktopStore((state) => state.updateStatus);
  const updateInfo = useDesktopStore((state) => state.updateInfo);
  const toggleClickThrough = useDesktopStore(
    (state) => state.toggleClickThrough,
  );
  const toggleLayoutLocked = useDesktopStore(
    (state) => state.toggleLayoutLocked,
  );
  const setSettingsOpen = useDesktopStore((state) => state.setSettingsOpen);
  const openSettingsAt = useDesktopStore((state) => state.openSettingsAt);
  const setGuideOpen = useDesktopStore((state) => state.setGuideOpen);
  const setQuickCapture = useDesktopStore((state) => state.setQuickCapture);
  const widgetsHidden = useDesktopStore((state) => state.widgetsHidden);
  const toggleWidgetsHidden = useDesktopStore(
    (state) => state.toggleWidgetsHidden,
  );
  const reapplyDesktopBottom = useDesktopStore(
    (state) => state.reapplyDesktopBottom,
  );
  const clearError = useDesktopStore((state) => state.clearError);

  const backupWarning = useJournalStore((s) => s.backupWarning);
  const saveStatus = useJournalStore((state) => state.saveStatus);
  const saveError = useJournalStore((state) => state.saveError);
  const skippedVersion = useJournalStore(
    (state) => state.updater.skippedVersion,
  );
  const canUndo = useJournalStore((state) => state.canUndo);
  const canRedo = useJournalStore((state) => state.canRedo);
  const undoLabel = useJournalStore((state) => state.undoLabel);
  const redoLabel = useJournalStore((state) => state.redoLabel);
  const undo = useJournalStore((state) => state.undo);
  const redo = useJournalStore((state) => state.redo);
  const pauseOnFullscreen = useJournalStore(
    (state) => state.wallpaper.pauseOnFullscreen,
  );
  const hasVideoWallpaper = useJournalStore(
    (state) =>
      (state.wallpaper.mode === "builtin" &&
        state.wallpaper.builtinType === "video") ||
      (state.wallpaper.mode === "custom" &&
        state.wallpaper.customKind === "video"),
  );
  const showFullscreenSleepPill =
    pauseOnFullscreen &&
    isFullscreenPaused &&
    (particlesEnabled || hasVideoWallpaper);

  const showUpdatePill = Boolean(
    updateInfo?.hasUpdate && skippedVersion !== updateInfo.latestVersion,
  );

  return (
    <header
      data-cozy-interactive="true"
      data-cozy-guide-target="topbar"
      className="fixed top-4 right-4 z-30 w-[calc(65%-32px)] cozy-paper-pill cozy-bar-enter px-2 2xl:px-4 py-2 flex flex-col gap-1"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Brand */}
        <div className="flex items-center gap-2">
          <div className="hidden xl:flex w-7 h-7 rounded-xl bg-cozy-sakura/80 border border-cozy-border items-center justify-center shadow-journal-sm">
            <Sparkles className="w-4 h-4 text-cozy-coral" strokeWidth={2.2} />
          </div>
          <div className="leading-tight">
            <h1 className="font-display text-sm font-semibold text-cozy-cocoa tracking-wide flex items-center gap-1.5">
              CozyDesk
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-cozy-beige text-cozy-latte border border-cozy-border">
                v{appVersion}
              </span>
            </h1>
            <p
              title={lastActionText}
              className={`text-[10px] text-cozy-latte truncate max-2xl:!max-w-[115px] ${
                clickThrough ? "max-w-[280px]" : "max-w-[200px]"
              }`}
            >
              {lastActionText}
            </p>
          </div>
        </div>

        {/* Status pills */}
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-medium max-xl:flex-col max-xl:gap-0.5">
          {showUpdatePill && updateInfo && (
            <button
              type="button"
              onClick={() => openSettingsAt("system")}
              title={`发现新版本 v${updateInfo.latestVersion}，点击查看更新日志并一键更新`}
              className="cozy-update-pill inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-cozy-sakura/85 border-cozy-peach text-cozy-coral hover:bg-cozy-peach hover:text-cozy-paper font-semibold transition-all active:scale-[0.97]"
            >
              <ArrowUpCircle className="w-3 h-3" />
              {updateStatus === "ready"
                ? `安装 v${updateInfo.latestVersion}`
                : `发现 v${updateInfo.latestVersion}`}
            </button>
          )}

          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${clickThrough ? "" : "max-xl:hidden"} ${
              clickThrough
                ? "bg-cozy-sky/15 border-cozy-sky/40 text-cozy-sky"
                : "bg-cozy-sakura/55 border-cozy-peach/45 text-cozy-cocoa"
            }`}
          >
            {clickThrough ? (
              <EyeOff className="w-3 h-3" />
            ) : (
              <Eye className="w-3 h-3 text-cozy-peach" />
            )}
            {clickThrough ? <>穿透中<span className="hidden xl:inline"> · 右键状态栏图标关闭</span><span className="xl:hidden">右键托盘关闭</span></> : "交互"}
          </span>

          {showFullscreenSleepPill && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-cozy-star/30 border-cozy-star-stroke/45 text-cozy-cocoa">
              <PauseCircle className="w-3 h-3 text-cozy-star-stroke" />
              全屏节能
            </span>
          )}

          {backupWarning && saveStatus !== "error" ?
            <button
              type="button"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-cozy-coral/12 border-cozy-coral/35 text-cozy-coral hover:bg-cozy-coral/20 transition-colors"
              title="手账已保存，点此查看备份异常"
              onClick={() => openSettingsAt("safety")}
            >
              <CloudOff className="w-3 h-3" />
              备份异常
            </button>
          : <span
            title={
              saveError ??
              (isTauri
                ? "自动防抖写入 %APPDATA%\\CozyDesk\\store.json"
                : "浏览器预览模式写入 localStorage")
            }
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${
              saveStatus === "error"
                ? "bg-cozy-coral/12 border-cozy-coral/35 text-cozy-coral"
                : saveStatus === "saving"
                  ? "bg-cozy-star/30 border-cozy-star-stroke/45 text-cozy-cocoa"
                  : "bg-cozy-mint border-cozy-mint-border text-cozy-cocoa"
            }`}
          >
            {saveStatus === "saving" ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin text-cozy-star-stroke" />
                保存中
              </>
            ) : saveStatus === "error" ? (
              <>
                <CloudOff className="w-3 h-3" />
                失败
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3 text-cozy-sage" />
                已保存
              </>
            )}
          </span>}
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-1 max-2xl:[&>button]:px-1.5">
          <button
            type="button"
            onClick={openJournal}
            aria-label="搜索与周览"
            aria-keyshortcuts="Control+K"
            title="搜索与周览 (Ctrl+K)"
            className="inline-flex items-center gap-1 rounded-xl border border-cozy-border bg-cozy-paper px-2 py-1 text-[11px] font-semibold text-cozy-cocoa hover:bg-cozy-sakura/55 transition-all active:scale-[0.97]"
          >
            <Search className="w-3 h-3" />
            搜索与周览
          </button>
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            aria-label="撤销"
            title={undoLabel ? `撤销：${undoLabel} (Ctrl+Z)` : "暂无可撤销操作"}
            className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/55 text-cozy-cocoa border border-cozy-border transition-all active:scale-[0.95] disabled:opacity-35 disabled:hover:bg-cozy-paper"
          >
            <Undo2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            aria-label="重做"
            title={redoLabel ? `重做：${redoLabel} (Ctrl+Shift+Z)` : "暂无可重做操作"}
            className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/55 text-cozy-cocoa border border-cozy-border transition-all active:scale-[0.95] disabled:opacity-35 disabled:hover:bg-cozy-paper"
          >
            <Redo2 className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => setQuickCapture(true, "todo")}
            title="快速记录待办或便签（默认 Alt+Space）"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold bg-cozy-sakura/55 hover:bg-cozy-sakura/85 text-cozy-cocoa border border-cozy-peach/45 transition-all active:scale-[0.97]"
          >
            <Plus className="w-3 h-3 text-cozy-coral" />
            速记
          </button>

          <button
            type="button"
            onClick={() => void toggleWidgetsHidden(!widgetsHidden)}
            title="隐私模式：一键隐藏/显示所有手账组件（默认 Ctrl+Alt+H）"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-medium bg-cozy-paper hover:bg-cozy-beige text-cozy-latte hover:text-cozy-cocoa border border-cozy-border transition-all active:scale-[0.97]"
          >
            <EyeOff className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            title="打开新手使用教程与功能介绍"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-cozy-paper hover:bg-cozy-sky/12 text-cozy-cocoa border border-cozy-border transition-all active:scale-[0.97]"
          >
            <BookOpen className="w-3 h-3 text-cozy-sky" />
            <span className="max-2xl:sr-only">使用教程</span>
          </button>

          <button
            type="button"
            title="壁纸与设置"
            onClick={() => setSettingsOpen(true)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-cozy-paper hover:bg-cozy-sakura/55 text-cozy-cocoa border border-cozy-border transition-all active:scale-[0.97]"
          >
            <Settings className="w-3 h-3 text-cozy-peach" />
            <span className="max-xl:sr-only">壁纸与设置</span>
          </button>

          <button
            type="button"
            disabled={isSyncing}
            title={layoutLocked ? "解锁排版" : "锁定排版"}
            onClick={() => void toggleLayoutLocked(!layoutLocked)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-cozy-beige hover:bg-cozy-sakura/70 text-cozy-cocoa border border-cozy-border transition-all active:scale-[0.97] disabled:opacity-60"
          >
            {layoutLocked ? (
              <>
                <Unlock className="w-3 h-3" />
                <span className="max-2xl:sr-only">解锁排版</span>
              </>
            ) : (
              <>
                <Lock className="w-3 h-3" />
                <span className="max-2xl:sr-only">锁定排版</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void toggleClickThrough(!clickThrough)}
            title="开启后桌面所有手账卡片与按钮将无法选中；如需恢复修改，请在右下角任务栏状态栏（系统托盘）右键本软件图标选择「关闭穿透模式」"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-cozy-peach hover:bg-cozy-coral text-cozy-paper border border-cozy-peach shadow-journal-sm transition-all active:scale-[0.97] disabled:opacity-60"
          >
            {clickThrough ? (
              <>
                <Eye className="w-3 h-3" />
                <span className="max-xl:sr-only">关穿透</span>
              </>
            ) : (
              <>
                <EyeOff className="w-3 h-3" />
                <span className="max-xl:sr-only">开穿透</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void reapplyDesktopBottom()}
            title="重新贴合桌面底层 (HWND_BOTTOM)"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-medium bg-cozy-paper hover:bg-cozy-beige text-cozy-latte border border-cozy-border transition-all active:scale-[0.97] disabled:opacity-60"
          >
            <Layers className="w-3 h-3" />
          </button>
        </div>
      </div>

      {(errorMessage || saveError) && (
        <div className="flex items-center justify-between gap-2 text-[11px] px-2.5 py-1 rounded-xl bg-cozy-coral/12 border border-cozy-coral/35 text-cozy-coral">
          <span className="truncate">{errorMessage ?? saveError}</span>
          {saveError && (
            <button type="button" className="underline font-medium shrink-0"
              onClick={() => void useJournalStore.getState().flushSave()}>
              重试保存
            </button>
          )}
          {errorMessage && (
            <button
              type="button"
              onClick={clearError}
              className="underline font-medium shrink-0"
            >
              关闭
            </button>
          )}
        </div>
      )}
    </header>
  );
});
