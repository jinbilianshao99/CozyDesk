import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Heart,
  BookOpen,
  Check,
  Film,
  ImagePlus,
  LayoutGrid,
  MonitorCheck,
  Palette,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Type,
  X,
} from "lucide-react";
import { CarePanel } from "./CarePanel";
import { normalizeLoadedData } from "../stores/journalStore";
import { DataSafetyPanel } from "./DataSafetyPanel";
import { ShortcutSettingsPanel } from "./ShortcutSettingsPanel";
import { TypographySettingsPanel } from "./TypographySettingsPanel";
import { UpdateSettingsCard } from "./UpdateSettingsCard";
import {
  exportStoreBackup,
  fetchAutostartEnabled,
  importStoreBackup,
  pickAndImportWallpaper,
  setNativeAutostartEnabled,
  syncNativeSystemWallpaper,
  toAssetUrl,
  type BuiltinWallpaper,
} from "../lib/desktopBridge";
import { useDesktopStore, type SettingsTabId } from "../stores/desktopStore";
import {
  CORE_WIDGET_IDS,
  OPTIONAL_WIDGET_IDS,
  WIDGET_LABELS,
  computeDefaultLayouts,
  useJournalStore,
  type JournalStoreData,
  type ParticleStyle,
} from "../stores/journalStore";

import { PRESET_LIST } from "../lib/wallpaperPlan";
import { FavoriteToggle, WallpaperPlanPanel } from "./WallpaperPlanPanel";

const PARTICLE_LIST: ReadonlyArray<{ id: ParticleStyle; label: string }> = [
  { id: "snow", label: "柔光飘雪" },
  { id: "stardust", label: "奶油星尘" },
  { id: "petals", label: "樱花花瓣" },
];

type BuiltinFilter = "all" | "static" | "video";

const BUILTIN_FILTER_TABS: ReadonlyArray<{ id: BuiltinFilter; label: string }> =
  [
    { id: "all", label: "全部" },
    { id: "static", label: "静态" },
    { id: "video", label: "动态" },
  ];

const BuiltinWallpaperCard = memo(function BuiltinWallpaperCard({
  item,
  selected,
  posterUrl,
  onSelect,
}: {
  item: BuiltinWallpaper;
  selected: boolean;
  posterUrl?: string;
  onSelect: (item: BuiltinWallpaper) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hovered, setHovered] = useState(false);
  const src = useMemo(() => toAssetUrl(item.path), [item.path]);
  const hasPoster = item.type === "video" && Boolean(posterUrl);

  const handleMouseEnter = () => {
    setHovered(true);
    if (item.type !== "video" || hasPoster) return;
    const el = videoRef.current;
    if (!el) return;
    void el.play().catch(() => {
      // Ignore preview autoplay rejections.
    });
  };

  const handleMouseLeave = () => {
    setHovered(false);
    if (item.type !== "video" || hasPoster) return;
    const el = videoRef.current;
    if (!el) return;
    el.pause();
    try {
      el.currentTime = 0;
    } catch {
      // Ignore reset errors before metadata is loaded.
    }
  };

  return (
    <button
      type="button"
      onClick={() => onSelect(item)}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      className={`group relative rounded-xl overflow-hidden border text-left transition-all bg-cozy-beige/50 ${
        selected
          ? "border-cozy-peach ring-2 ring-cozy-peach/45 shadow-journal-sm"
          : "border-cozy-border hover:border-cozy-peach/70"
      }`}
    >
      <div className="relative aspect-video w-full overflow-hidden bg-cozy-beige">
        {item.type === "video" ? (
          hasPoster && !hovered ? (
            <img
              src={posterUrl}
              alt={item.name}
              loading="lazy"
              decoding="async"
              draggable={false}
              className="w-full h-full object-cover pointer-events-none transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <video
              ref={videoRef}
              src={src}
              poster={posterUrl}
              autoPlay={hasPoster && hovered}
              muted
              loop
              playsInline
              preload={hasPoster ? "auto" : "metadata"}
              className="w-full h-full object-cover pointer-events-none transition-transform duration-300 group-hover:scale-[1.03]"
            />
          )
        ) : (
          <img
            src={src}
            alt={item.name}
            loading="lazy"
            decoding="async"
            draggable={false}
            className="w-full h-full object-cover pointer-events-none transition-transform duration-300 group-hover:scale-[1.04]"
          />
        )}

        {/* Top-right LIVE badge for dynamic wallpapers */}
        {item.type === "video" && (
          <span className="pointer-events-none absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-cozy-peach/95 text-cozy-paper text-[9px] font-bold tracking-wide shadow-journal-sm">
            <Film className="w-2.5 h-2.5" strokeWidth={2.4} />
            LIVE
          </span>
        )}

        {/* Selected indicator */}
        {selected && (
          <span className="pointer-events-none absolute top-1.5 left-1.5 w-4 h-4 rounded-full bg-cozy-peach text-cozy-paper flex items-center justify-center shadow-journal-sm">
            <Check className="w-2.5 h-2.5" strokeWidth={3} />
          </span>
        )}

        {/* Bottom warm cocoa gradient caption */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 px-2 pt-4 pb-1 flex items-center justify-between gap-1"
          style={{
            background:
              "linear-gradient(to top, rgba(92, 70, 56, 0.72) 0%, rgba(92, 70, 56, 0.25) 60%, rgba(92, 70, 56, 0) 100%)",
          }}
        >
          <span className="text-[10px] font-medium text-cozy-paper truncate">
            {item.name}
          </span>
        </div>
      </div>
    </button>
  );
});

function SettingsModalContent({ onClose }: { onClose: () => void }) {
  const particlesEnabled = useDesktopStore((state) => state.particlesEnabled);
  const isFullscreenPaused = useDesktopStore(
    (state) => state.isFullscreenPaused,
  );
  const builtinWallpapers = useDesktopStore((state) => state.builtinWallpapers);
  const builtinWallpapersLoading = useDesktopStore(
    (state) => state.builtinWallpapersLoading,
  );
  const refreshBuiltinWallpapers = useDesktopStore(
    (state) => state.refreshBuiltinWallpapers,
  );
  const toggleParticlesEnabled = useDesktopStore(
    (state) => state.toggleParticlesEnabled,
  );
  const setGuideOpen = useDesktopStore((state) => state.setGuideOpen);
  const settingsTab = useDesktopStore((state) => state.settingsTab);
  const setSettingsTab = useDesktopStore((state) => state.setSettingsTab);
  const settingsFocusModule = useDesktopStore(
    (state) => state.settingsFocusModule,
  );
  const isTauri = useDesktopStore((state) => state.isTauri);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);
  const updateInfo = useDesktopStore((state) => state.updateInfo);

  const wallpaper = useJournalStore((state) => state.wallpaper);
  const updateWallpaper = useJournalStore((state) => state.updateWallpaper);
  const layouts = useJournalStore((state) => state.layouts);
  const updateWidgetLayout = useJournalStore(
    (state) => state.updateWidgetLayout,
  );
  const resetLayouts = useJournalStore((state) => state.resetLayouts);
  const quote = useJournalStore((state) => state.quote);
  const updateQuote = useJournalStore((state) => state.updateQuote);
  const skippedVersion = useJournalStore(
    (state) => state.updater.skippedVersion,
  );
  const hasUnskippedUpdate = Boolean(
    updateInfo?.hasUpdate && skippedVersion !== updateInfo.latestVersion,
  );
  const flushSave = useJournalStore((state) => state.flushSave);
  const exportCurrentData = useJournalStore((state) => state.exportCurrentData);
  const applyImportedBackup = useJournalStore(
    (state) => state.applyImportedBackup,
  );

  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<JournalStoreData | null>(null);
  const [keepStyle, setKeepStyle] = useState(false);
  const comparison = useMemo(() => {
    if (!preview) return [];
    const counts = (data: JournalStoreData) => [
      data.todos.length, data.memos.length, data.plans.length, data.scheduleItems.length,
      data.countdowns.length, Object.keys(data.calendarCheckIns).length, data.trash.length,
    ];
    const before = counts(exportCurrentData());
    const after = counts(normalizeLoadedData(preview));
    return ["待办", "便签", "计划", "日程", "倒数日", "打卡日期", "回收站"].map((name,i) =>
      ({ name, before: before[i], after: after[i] }));
  }, [preview, exportCurrentData]);
  const previewDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (preview) {
      setKeepStyle(false);
      previewDialog.current?.showModal();
    }
    else previewDialog.current?.close();
  }, [preview]);
  const [autostart, setAutostart] = useState(false);
  const [search, setSearch] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [builtinFilter, setBuiltinFilter] = useState<BuiltinFilter>("all");
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !previewDialog.current?.open) onClose();
    };
    window.addEventListener("keydown", onKeyDown);

    if (isTauri) {
      void fetchAutostartEnabled()
        .then(setAutostart)
        .catch(() => {});
    }

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, isTauri]);

  useEffect(() => {
    if (isTauri && settingsTab === "wallpaper") {
      void refreshBuiltinWallpapers();
    }
  }, [isTauri, settingsTab, refreshBuiltinWallpapers]);

  const staticPosterMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of builtinWallpapers) {
      if (item.type === "static" && !map.has(item.name)) {
        map.set(item.name, toAssetUrl(item.path));
      }
    }
    return map;
  }, [builtinWallpapers]);

  const filteredBuiltinWallpapers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return builtinWallpapers.filter((item) =>
      (builtinFilter === "all" || item.type === builtinFilter) &&
      (!favoritesOnly || wallpaper.plan.favorites.includes(item.id)) &&
      item.fileName.toLowerCase().includes(query));
  }, [builtinWallpapers, builtinFilter, search, favoritesOnly, wallpaper.plan.favorites]);

  const activeSyncPath =
    wallpaper.mode === "builtin"
      ? wallpaper.builtinCanSyncSystem
        ? wallpaper.builtinPath
        : null
      : wallpaper.mode === "custom"
        ? wallpaper.customCanSyncSystem
          ? wallpaper.customPath
          : null
        : wallpaper.customCanSyncSystem
          ? wallpaper.customPath
          : null;

  const effectiveLayouts =
    layouts ??
    computeDefaultLayouts(
      typeof window !== "undefined" ? window.innerWidth : 1920,
      typeof window !== "undefined" ? window.innerHeight : 1080,
    );

  const handleImportMedia = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const imported = await pickAndImportWallpaper();
      if (!imported) return;
      updateWallpaper({
        mode: "custom",
        customPath: imported.path,
        customFileName: imported.fileName,
        customKind: imported.kind,
        customCanSyncSystem: imported.canSyncSystem,
      });
      if (wallpaper.syncSystemWallpaper && imported.canSyncSystem) {
        await syncNativeSystemWallpaper(imported.path);
        setFeedback({
          kind: "ok",
          text: `已导入「${imported.fileName}」并同步系统壁纸`,
        });
      } else {
        setFeedback({
          kind: "ok",
          text: `已导入${imported.kind === "video" ? "动态视频" : "静态图片"}「${imported.fileName}」`,
        });
      }
      recordInteraction("设置：导入自定义壁纸");
    } catch (error) {
      setFeedback({ kind: "err", text: String(error) });
    } finally {
      setBusy(false);
    }
  };

  const syncSystemWallpaper = wallpaper.syncSystemWallpaper;
  const handleSelectBuiltin = useCallback(
    async (item: BuiltinWallpaper) => {
      setFeedback(null);
      updateWallpaper({
        mode: "builtin",
        builtinId: item.id,
        builtinPath: item.path,
        builtinName: item.name,
        builtinType: item.type,
        builtinCanSyncSystem: item.canSyncSystem,
      });
      if (
        item.type === "static" &&
        item.canSyncSystem &&
        syncSystemWallpaper
      ) {
        try {
          await syncNativeSystemWallpaper(item.path);
          setFeedback({
            kind: "ok",
            text: `已切换内置壁纸「${item.name}」并同步系统壁纸`,
          });
        } catch (error) {
          setFeedback({
            kind: "err",
            text: `已切换内置壁纸，但同步系统壁纸失败：${String(error)}`,
          });
        }
      } else {
        setFeedback({
          kind: "ok",
          text: `已切换内置${item.type === "video" ? "动态" : "静态"}壁纸「${item.name}」`,
        });
      }
      recordInteraction(`设置：切换内置壁纸「${item.name}」`);
    },
    [updateWallpaper, syncSystemWallpaper, recordInteraction],
  );

  const handleSyncSystemNow = async () => {
    if (!activeSyncPath) return;
    setBusy(true);
    setFeedback(null);
    try {
      await syncNativeSystemWallpaper(activeSyncPath);
      setFeedback({
        kind: "ok",
        text: "已通过 SystemParametersInfoW 同步 Windows 系统壁纸",
      });
      recordInteraction("设置：同步系统静态壁纸");
    } catch (error) {
      setFeedback({ kind: "err", text: String(error) });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAutostart = async () => {
    if (!isTauri) return;
    setBusy(true);
    setFeedback(null);
    try {
      const next = await setNativeAutostartEnabled(!autostart);
      setAutostart(next);
      setFeedback({
        kind: "ok",
        text: next ? "已开启开机自动启动" : "已关闭开机自动启动",
      });
      recordInteraction(next ? "设置：开启开机自启" : "设置：关闭开机自启");
    } catch (error) {
      setFeedback({ kind: "err", text: `设置开机自启失败：${String(error)}` });
    } finally {
      setBusy(false);
    }
  };

  const handleExportBackup = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await flushSave();
      const savedPath = await exportStoreBackup(exportCurrentData());
      if (savedPath) {
        setFeedback({ kind: "ok", text: `已导出备份至：${savedPath}` });
        recordInteraction("设置：导出 JSON 备份");
      }
    } catch (error) {
      setFeedback({ kind: "err", text: `导出备份失败：${String(error)}` });
    } finally {
      setBusy(false);
    }
  };

  const handleImportBackup = async (undo = false) => {
    setBusy(true);
    setFeedback(null);
    try {
      setPreview(await importStoreBackup<JournalStoreData>(undo));
    } catch (error) {
      setFeedback({ kind: "err", text: `读取备份失败：${String(error)}` });
    } finally {
      setBusy(false);
    }
  };

  const confirmRestore = async () => {
    if (!preview || busy) return;
    setBusy(true);
    try {
      const { layouts, wallpaper, quote, typography } = exportCurrentData();
      await applyImportedBackup(keepStyle ? { ...preview, layouts, wallpaper, quote, typography } : preview);
      setFeedback({ kind: "ok", text: "手账已恢复。如需撤销，请选择「恢复导入前的数据」。" });
      recordInteraction("设置：导入 JSON 恢复");
    } catch (error) {
      setFeedback({ kind: "err", text: `导入备份失败：${String(error)}` });
    } finally {
      setPreview(null);
      setBusy(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="cozy-fade-in fixed inset-0 z-50 flex items-center justify-center p-4 bg-cozy-cocoa/25 backdrop-blur-[3px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="cozy-modal-enter w-full max-w-[640px] max-h-[88vh] overflow-y-auto rounded-[20px] bg-cozy-paper border-[1.5px] border-cozy-border shadow-journal p-5 flex flex-col gap-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-cozy-border/80 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-cozy-sakura/80 border border-cozy-border flex items-center justify-center">
              <Palette className="w-4 h-4 text-cozy-coral" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-cozy-cocoa">
                壁纸与外观设置
              </h2>
              <p className="text-[11px] text-cozy-latte">
                主题壁纸、自定义字色、节假日高亮、小组件与在线更新
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="w-7 h-7 rounded-full hover:bg-cozy-beige flex items-center justify-center text-cozy-latte"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Top-level Settings Tabs */}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 rounded-xl bg-cozy-beige p-1 border border-cozy-border shrink-0">
          {(
            [
              { id: "wallpaper", label: "壁纸与动效", icon: Palette },
              { id: "typography", label: "字体与配色", icon: Type },
              { id: "system", label: "组件与系统", icon: SlidersHorizontal },
              { id: "care", label: "关爱提醒", icon: Heart },
              { id: "safety", label: "数据安全", icon: ShieldCheck },
            ] as ReadonlyArray<{
              id: SettingsTabId;
              label: string;
              icon: typeof Palette;
            }>
          ).map((tab) => {
            const Icon = tab.icon;
            const active = settingsTab === tab.id;
            const showUpdateDot = tab.id === "system" && hasUnskippedUpdate;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSettingsTab(tab.id)}
                className={`relative inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  active
                    ? "bg-cozy-peach text-cozy-paper shadow-journal-sm"
                    : "text-cozy-latte hover:text-cozy-cocoa hover:bg-cozy-paper/60"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                {showUpdateDot && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? "bg-cozy-paper" : "bg-cozy-coral animate-pulse"
                    }`}
                    aria-label="有可用更新"
                  />
                )}
              </button>
            );
          })}
        </div>

        {feedback && (
          <div
            className={`text-[11px] px-3 py-1.5 rounded-xl border ${
              feedback.kind === "ok"
                ? "bg-cozy-mint border-cozy-mint-border text-cozy-cocoa"
                : "bg-cozy-coral/12 border-cozy-coral/35 text-cozy-coral"
            }`}
          >
            {feedback.text}
          </div>
        )}

        {settingsTab === "typography" && (
          <TypographySettingsPanel focusModule={settingsFocusModule} />
        )}

        {settingsTab === "care" && <CarePanel />}

        {settingsTab === "safety" && (
          <DataSafetyPanel
            busy={busy}
            onFeedback={setFeedback}
            onPreview={setPreview}
            onExport={() => void handleExportBackup()}
            onImport={() => void handleImportBackup(false)}
            onUndoImport={() => void handleImportBackup(true)}
          />
        )}

        {settingsTab === "wallpaper" && (
          <>
            {/* Section 1: Wallpaper */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-cozy-peach" />
                  壁纸渲染模式
                </h3>
                <div className="flex items-center rounded-lg bg-cozy-beige p-0.5 border border-cozy-border text-[11px]">
                  {(
                    [
                      { id: "preset", label: "预设主题" },
                      { id: "builtin", label: "内置壁纸" },
                      { id: "custom", label: "自定义媒体" },
                      { id: "transparent", label: "原生透明" },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (m.id === "custom" && !wallpaper.customPath) {
                          void handleImportMedia();
                          return;
                        }
                        if (m.id === "builtin" && !wallpaper.builtinPath) {
                          if (builtinWallpapers.length > 0) {
                            void handleSelectBuiltin(builtinWallpapers[0]);
                          } else {
                            void refreshBuiltinWallpapers();
                          }
                          return;
                        }
                        updateWallpaper({ mode: m.id });
                      }}
                      className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                        wallpaper.mode === m.id
                          ? "bg-cozy-peach text-cozy-paper shadow-sm"
                          : "text-cozy-latte hover:text-cozy-cocoa"
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {PRESET_LIST.map((preset) => {
                  const selected =
                    wallpaper.mode === "preset" &&
                    wallpaper.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateWallpaper({
                          mode: "preset",
                          presetId: preset.id,
                        })
                      }
                      className={`relative rounded-xl border p-1.5 text-left transition-all ${
                        selected
                          ? "border-cozy-peach ring-2 ring-cozy-peach/35 bg-cozy-sakura/30"
                          : "border-cozy-border hover:border-cozy-peach/60 bg-cozy-beige/40"
                      }`}
                    >
                      <div
                        className="h-11 rounded-lg border border-cozy-border/60 mb-1.5"
                        style={{ background: preset.swatch }}
                      />
                      <div className="text-[11px] font-semibold text-cozy-cocoa flex items-center justify-between">
                        <span>{preset.name}</span>
                        {selected && (
                          <Check className="w-3.5 h-3.5 text-cozy-coral" />
                        )}
                      </div>
                      <div className="text-[10px] text-cozy-latte truncate">
                        {preset.desc}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Built-in Wallpaper Library (auto-scanned from data/) */}
              <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-cozy-cocoa">
                      内置壁纸库
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cozy-paper border border-cozy-border text-cozy-latte font-display">
                      {builtinWallpapers.length}
                    </span>
                    <button
                      type="button"
                      disabled={builtinWallpapersLoading || !isTauri}
                      onClick={() => void refreshBuiltinWallpapers()}
                      title="重新扫描 data/ 目录"
                      aria-label="重新扫描内置壁纸目录"
                      className="w-6 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/55 border border-cozy-border flex items-center justify-center text-cozy-latte hover:text-cozy-cocoa disabled:opacity-50 transition-colors"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${builtinWallpapersLoading ? "animate-spin" : ""}`}
                      />
                    </button>
                  </div>

                  <div className="flex items-center rounded-lg bg-cozy-paper p-0.5 border border-cozy-border text-[10px]">
                    {BUILTIN_FILTER_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setBuiltinFilter(tab.id)}
                        className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                          builtinFilter === tab.id
                            ? "bg-cozy-peach text-cozy-paper shadow-sm"
                            : "text-cozy-latte hover:text-cozy-cocoa"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2 items-center text-xs">
                  <input type="search" aria-label="搜索内置壁纸" placeholder="搜索壁纸名称或扩展名"
                    className="flex-1 min-w-0 bg-cozy-paper border border-cozy-border rounded-lg px-3 py-1.5 select-text"
                    value={search} onChange={(e) => setSearch(e.target.value)} />
                  <label className="flex gap-1 items-center">
                    <input type="checkbox" checked={favoritesOnly} onChange={(e) => setFavoritesOnly(e.target.checked)} />
                    仅看收藏
                  </label>
                </div>
                {filteredBuiltinWallpapers.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 max-h-[250px] overflow-y-auto pr-1">
                    {filteredBuiltinWallpapers.map((item) => {
                      const isSelected =
                        wallpaper.mode === "builtin" &&
                        (wallpaper.builtinId === item.id ||
                          wallpaper.builtinPath === item.path);
                      return (
                        <div key={item.id} className="flex flex-col gap-1">
                        <BuiltinWallpaperCard
                          item={item}
                          selected={isSelected}
                          posterUrl={
                            item.type === "video"
                              ? staticPosterMap.get(item.name)
                              : undefined
                          }
                          onSelect={handleSelectBuiltin}
                        />
                        <FavoriteToggle id={item.id} name={item.fileName} />
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-lg border border-dashed border-cozy-border bg-cozy-paper/60 px-3 py-5 text-center text-[11px] text-cozy-latte">
                    {!isTauri
                      ? "请在桌面客户端中浏览 data/ 内置壁纸库"
                      : builtinWallpapersLoading
                        ? "正在扫描 data/ 目录下的壁纸素材..."
                        : builtinWallpapers.length === 0
                          ? "data/ 目录中暂未发现支持的壁纸文件（支持 PNG/JPG/JPEG/WebP/MP4/WebM）"
                          : "没有匹配的壁纸，请更换关键词或取消筛选"}
                  </div>
                )}

                <p className="text-[10px] text-cozy-latte">
                  鼠标悬停在动态壁纸卡片上可预览播放，往根目录{" "}
                  <code className="px-1 py-0.5 rounded bg-cozy-paper border border-cozy-border/70 text-cozy-cocoa">
                    data/
                  </code>{" "}
                  增删素材后点击刷新即可自动识别。
                </p>
              </div>

              <div className="rounded-xl bg-cozy-beige/50 border border-cozy-border p-3 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-cozy-cocoa min-w-0">
                    <span className="font-medium">本地壁纸：</span>
                    <span className="text-cozy-latte">
                      {wallpaper.customFileName
                        ? `${wallpaper.customFileName} (${wallpaper.customKind === "video" ? "视频" : "图片"})`
                        : "支持 PNG/JPG/WebP 或 MP4/WebM 静音循环视频"}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !isTauri}
                    onClick={() => void handleImportMedia()}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-colors disabled:bg-cozy-beige disabled:text-cozy-latte disabled:border disabled:border-cozy-border disabled:shadow-none shrink-0"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    导入图片/视频
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-cozy-border/60">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-cozy-cocoa cursor-pointer">
                    <input
                      type="checkbox"
                      checked={wallpaper.syncSystemWallpaper}
                      onChange={(e) =>
                        updateWallpaper({
                          syncSystemWallpaper: e.target.checked,
                        })
                      }
                      className="accent-[#E8989A]"
                    />
                    应用静态图时同步 Windows 系统壁纸
                  </label>

                  <button
                    type="button"
                    disabled={busy || !isTauri || !activeSyncPath}
                    onClick={() => void handleSyncSystemNow()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/50 border border-cozy-border text-[11px] text-cozy-cocoa disabled:bg-cozy-beige disabled:text-cozy-latte"
                  >
                    <MonitorCheck className="w-3 h-3 text-cozy-sky" />
                    同步系统壁纸
                  </button>
                </div>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-cozy-cocoa cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wallpaper.pauseOnFullscreen}
                    onChange={(e) =>
                      updateWallpaper({
                        pauseOnFullscreen: e.target.checked,
                      })
                    }
                    className="accent-[#E8989A]"
                  />
                  全屏应用自动休眠（检测到全屏游戏/视频时自动暂停动态壁纸与粒子）
                </label>

                <label className="flex items-center justify-between gap-3 text-[11px] text-cozy-latte pt-0.5">
                  <span>壁纸柔光遮罩</span>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={45}
                      step={1}
                      value={Math.round(wallpaper.dimOverlay * 100)}
                      onChange={(e) =>
                        updateWallpaper({
                          dimOverlay: Number(e.target.value) / 100,
                        })
                      }
                      className="w-28 accent-[#E8989A]"
                    />
                    <span className="w-8 text-right font-display text-cozy-cocoa">
                      {Math.round(wallpaper.dimOverlay * 100)}%
                    </span>
                  </div>
                </label>
              </div>
            </section>

            <WallpaperPlanPanel />

            {/* Section 2: Ambient Particles */}
            <section className="space-y-2 border-t border-cozy-border/70 pt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cozy-star-stroke" />
                  轻量氛围粒子层
                </h3>
                <span className="text-[10px] text-cozy-latte">
                  {wallpaper.pauseOnFullscreen && isFullscreenPaused
                    ? "全屏应用运行中 · 已自动休眠"
                    : particlesEnabled
                      ? "30fps 低耗运行中"
                      : "已关闭（0% 动画消耗）"}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cozy-beige/45 border border-cozy-border px-3 py-2">
                <button
                  type="button"
                  onClick={() => void toggleParticlesEnabled(!particlesEnabled)}
                  className={`px-3 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                    particlesEnabled
                      ? "bg-cozy-peach text-cozy-paper border-cozy-peach"
                      : "bg-cozy-paper text-cozy-latte border-cozy-border hover:text-cozy-cocoa"
                  }`}
                >
                  {particlesEnabled ? "已开启飘雪/光晕" : "动效已关闭"}
                </button>

                <div className="flex items-center gap-1.5">
                  {PARTICLE_LIST.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        updateWallpaper({ particleStyle: item.id })
                      }
                      className={`px-2 py-1 rounded-lg text-[11px] border transition-colors ${
                        wallpaper.particleStyle === item.id
                          ? "bg-cozy-star/35 border-cozy-star-stroke/60 text-cozy-cocoa font-medium"
                          : "bg-cozy-paper border-cozy-border text-cozy-latte hover:text-cozy-cocoa"
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>
          </>
        )}

        {settingsTab === "system" && (
          <>
            {/* Online Updates via GitHub Releases */}
            <UpdateSettingsCard />

            {/* Section 3: Core & Optional Mini Widgets */}
            <section className="space-y-2 border-t border-cozy-border/70 pt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
                  <LayoutGrid className="w-3.5 h-3.5 text-cozy-sky" />
                  组件显隐与默认排版
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    resetLayouts(window.innerWidth, window.innerHeight);
                    recordInteraction("设置：重置默认排版");
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border text-[11px] text-cozy-cocoa"
                >
                  <RotateCcw className="w-3 h-3" />
                  重置排版
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {CORE_WIDGET_IDS.map((id) => {
                  const visible = effectiveLayouts[id].visible;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() =>
                        updateWidgetLayout(id, { visible: !visible })
                      }
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium border transition-colors ${
                        visible
                          ? "bg-cozy-mint border-cozy-mint-border text-cozy-cocoa"
                          : "bg-cozy-paper border-cozy-border text-cozy-latte"
                      }`}
                    >
                      <Check
                        className={`w-3 h-3 ${visible ? "text-cozy-sage opacity-100" : "opacity-25"}`}
                      />
                      {WIDGET_LABELS[id]}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => updateQuote({ hidden: !quote.hidden })}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-medium border transition-colors ${
                    !quote.hidden
                      ? "bg-cozy-mint border-cozy-mint-border text-cozy-cocoa"
                      : "bg-cozy-paper border-cozy-border text-cozy-latte"
                  }`}
                >
                  <Check
                    className={`w-3 h-3 ${!quote.hidden ? "text-cozy-sage opacity-100" : "opacity-25"}`}
                  />
                  左上角语录
                </button>
              </div>

              <div className="rounded-xl bg-cozy-beige/45 border border-dashed border-cozy-peach/55 p-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-cozy-latte font-medium">
                  治愈拓展小组件（默认收纳）：
                </span>
                <div className="flex items-center gap-1.5">
                  {OPTIONAL_WIDGET_IDS.map((id) => {
                    const visible = effectiveLayouts[id].visible;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          updateWidgetLayout(id, { visible: !visible });
                          recordInteraction(
                            `设置：${!visible ? "开启" : "收纳"}${WIDGET_LABELS[id]}`,
                          );
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold border transition-colors ${
                          visible
                            ? "bg-cozy-peach text-cozy-paper border-cozy-peach shadow-journal-sm"
                            : "bg-cozy-paper border-cozy-peach/45 text-cozy-cocoa hover:bg-cozy-sakura/45"
                        }`}
                      >
                        <Check
                          className={`w-3 h-3 ${visible ? "opacity-100" : "opacity-25"}`}
                        />
                        {WIDGET_LABELS[id]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Section 4: System Autostart */}
            <section className="space-y-2 border-t border-cozy-border/70 pt-3">
              <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
                <Power className="w-3.5 h-3.5 text-cozy-coral" />
                系统启动与教程
              </h3>

              <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={busy || !isTauri}
                  onClick={() => void handleToggleAutostart()}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors disabled:bg-cozy-beige disabled:text-cozy-latte disabled:border-cozy-border ${
                    autostart
                      ? "bg-cozy-sage text-cozy-paper border-cozy-sage"
                      : "bg-cozy-paper text-cozy-cocoa border-cozy-border hover:bg-cozy-sakura/45"
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                  {autostart ? "开机自动启动：已开启" : "开机自动启动：已关闭"}
                </button>

                <button
                  type="button"
                  onClick={() => setGuideOpen(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cozy-paper hover:bg-cozy-sky/12 border border-cozy-border text-[11px] font-medium text-cozy-cocoa"
                >
                  <BookOpen className="w-3.5 h-3.5 text-cozy-sky" />
                  使用教程
                </button>
              </div>
            </section>

            <ShortcutSettingsPanel onFeedback={setFeedback} />
          </>
        )}
        <dialog
          ref={previewDialog}
          aria-label="确认恢复手账"
          className="m-auto w-[380px] max-w-[90vw] rounded-2xl border border-cozy-border bg-cozy-paper p-5 text-sm text-cozy-cocoa shadow-journal backdrop:bg-cozy-cocoa/30"
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) setPreview(null);
          }}
        >
          {preview && (
            <>
              <h3 className="font-semibold">确认恢复手账</h3>
              <table className="my-3 w-full text-xs text-right leading-6">
                <thead><tr><th className="text-left">内容</th><th>当前</th><th>恢复后</th></tr></thead>
                <tbody>{comparison.map(({name, before, after}) => (
                  <tr key={name} className="border-t border-cozy-border">
                    <td className="text-left">{name}</td><td>{before}</td>
                    <td className={before > after ? "text-cozy-coral font-semibold" : ""}>{after}</td>
                  </tr>
                ))}</tbody>
              </table>
              <label className="flex items-center gap-2 text-xs my-3">
                <input type="checkbox" checked={keepStyle} disabled={busy} onChange={(e) => setKeepStyle(e.target.checked)}/>
                保留当前布局、壁纸、语录和字体配色
              </label>
              <p className="text-xs leading-relaxed text-cozy-latte">
                恢复会替换手账并重置计时，保留本机快捷键、关爱提醒和备份目录。当前手账会覆盖上一次导入恢复点。壁纸文件不会随备份迁移。
              </p>
              <div className="mt-4 flex items-center justify-end gap-3">
                <button type="button" disabled={busy} onClick={() => setPreview(null)}>取消</button>
                <button type="button" disabled={busy} onClick={() => void confirmRestore()}
                  className="rounded-xl bg-cozy-peach px-3 py-2 text-cozy-paper disabled:opacity-50">
                  {busy ? "正在恢复…" : "确认替换"}
                </button>
              </div>
            </>
          )}
        </dialog>
      </div>
    </div>
  );
}

export function SettingsModal() {
  const settingsOpen = useDesktopStore((state) => state.settingsOpen);
  const setSettingsOpen = useDesktopStore((state) => state.setSettingsOpen);
  const handleClose = useCallback(() => setSettingsOpen(false), [setSettingsOpen]);

  return settingsOpen ? <SettingsModalContent onClose={handleClose} /> : null;
}
