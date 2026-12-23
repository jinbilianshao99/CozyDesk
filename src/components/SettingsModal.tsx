import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  Download,
  ImagePlus,
  LayoutGrid,
  MonitorCheck,
  Palette,
  Power,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  exportStoreBackup,
  fetchAutostartEnabled,
  importStoreBackup,
  pickAndImportWallpaper,
  setNativeAutostartEnabled,
  syncNativeSystemWallpaper,
} from "../lib/desktopBridge";
import { useDesktopStore } from "../stores/desktopStore";
import {
  CORE_WIDGET_IDS,
  OPTIONAL_WIDGET_IDS,
  WIDGET_LABELS,
  computeDefaultLayouts,
  useJournalStore,
  type ParticleStyle,
  type WallpaperPresetId,
} from "../stores/journalStore";

const PRESET_LIST: ReadonlyArray<{
  id: WallpaperPresetId;
  name: string;
  desc: string;
  swatch: string;
}> = [
  {
    id: "warm-winter",
    name: "暖冬奶油粉",
    desc: "奶油米与暖粉雪丘",
    swatch: "linear-gradient(135deg, #FDF6E9 0%, #F3D9D4 60%, #EBCBC4 100%)",
  },
  {
    id: "spring-sakura",
    name: "春日樱花米",
    desc: "樱花粉与浅雾鼠尾草",
    swatch: "linear-gradient(135deg, #FDF6E9 0%, #F5D6D3 52%, #E3EDE2 100%)",
  },
  {
    id: "starry-latte",
    name: "晚安拿铁星夜",
    desc: "可可拿铁与微光弯月",
    swatch: "linear-gradient(135deg, #6E5748 0%, #9B7A67 58%, #D7B4A0 100%)",
  },
];

const PARTICLE_LIST: ReadonlyArray<{ id: ParticleStyle; label: string }> = [
  { id: "snow", label: "柔光飘雪" },
  { id: "stardust", label: "奶油星尘" },
  { id: "petals", label: "樱花花瓣" },
];

export function SettingsModal() {
  const settingsOpen = useDesktopStore((state) => state.settingsOpen);
  const setSettingsOpen = useDesktopStore((state) => state.setSettingsOpen);
  const particlesEnabled = useDesktopStore((state) => state.particlesEnabled);
  const isFullscreenPaused = useDesktopStore(
    (state) => state.isFullscreenPaused,
  );
  const toggleParticlesEnabled = useDesktopStore(
    (state) => state.toggleParticlesEnabled,
  );
  const isTauri = useDesktopStore((state) => state.isTauri);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const wallpaper = useJournalStore((state) => state.wallpaper);
  const updateWallpaper = useJournalStore((state) => state.updateWallpaper);
  const layouts = useJournalStore((state) => state.layouts);
  const updateWidgetLayout = useJournalStore(
    (state) => state.updateWidgetLayout,
  );
  const resetLayouts = useJournalStore((state) => state.resetLayouts);
  const quote = useJournalStore((state) => state.quote);
  const updateQuote = useJournalStore((state) => state.updateQuote);
  const flushSave = useJournalStore((state) => state.flushSave);
  const exportCurrentData = useJournalStore((state) => state.exportCurrentData);
  const applyImportedBackup = useJournalStore(
    (state) => state.applyImportedBackup,
  );

  const [busy, setBusy] = useState(false);
  const [autostart, setAutostart] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);

    if (isTauri) {
      void fetchAutostartEnabled()
        .then(setAutostart)
        .catch(() => {});
    }

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [settingsOpen, setSettingsOpen, isTauri]);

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

  const handleSyncSystemNow = async () => {
    if (!wallpaper.customPath || !wallpaper.customCanSyncSystem) return;
    setBusy(true);
    setFeedback(null);
    try {
      await syncNativeSystemWallpaper(wallpaper.customPath);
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

  const handleImportBackup = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const imported = await importStoreBackup<unknown>();
      if (imported === null) return;
      applyImportedBackup(imported);
      setFeedback({ kind: "ok", text: "已成功恢复 JSON 备份并同步至本地" });
      recordInteraction("设置：导入 JSON 恢复");
    } catch (error) {
      setFeedback({ kind: "err", text: `导入备份失败：${String(error)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {settingsOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => setSettingsOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-cozy-cocoa/25 backdrop-blur-[3px]"
        >
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[560px] max-h-[88vh] overflow-y-auto rounded-[20px] bg-cozy-paper border-[1.5px] border-cozy-border shadow-journal p-5 flex flex-col gap-4"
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
                    主题壁纸、氛围粒子、小组件开关、开机自启与备份
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="关闭设置"
                className="w-7 h-7 rounded-full hover:bg-cozy-beige flex items-center justify-center text-cozy-latte"
              >
                <X className="w-4 h-4" />
              </button>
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
                    导入静态图时自动同步 Windows 系统壁纸
                  </label>

                  <button
                    type="button"
                    disabled={
                      busy ||
                      !isTauri ||
                      !wallpaper.customPath ||
                      !wallpaper.customCanSyncSystem
                    }
                    onClick={() => void handleSyncSystemNow()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/50 border border-cozy-border text-[11px] text-cozy-cocoa disabled:bg-cozy-beige disabled:text-cozy-latte"
                  >
                    <MonitorCheck className="w-3 h-3 text-cozy-sky" />
                    同步系统壁纸
                  </button>
                </div>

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

            {/* Section 2: Ambient Particles */}
            <section className="space-y-2 border-t border-cozy-border/70 pt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-cozy-star-stroke" />
                  轻量氛围粒子层
                </h3>
                <span className="text-[10px] text-cozy-latte">
                  {isFullscreenPaused
                    ? "全屏应用运行中 · 已自动暂停"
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

            {/* Section 4: System Autostart & JSON Backup */}
            <section className="space-y-2 border-t border-cozy-border/70 pt-3">
              <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
                <Power className="w-3.5 h-3.5 text-cozy-coral" />
                系统与数据备份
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

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExportBackup()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cozy-paper hover:bg-cozy-sakura/45 border border-cozy-border text-[11px] font-medium text-cozy-cocoa disabled:opacity-55"
                  >
                    <Download className="w-3.5 h-3.5 text-cozy-sky" />
                    导出 JSON 备份
                  </button>
                  <button
                    type="button"
                    disabled={busy || !isTauri}
                    onClick={() => void handleImportBackup()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-cozy-paper hover:bg-cozy-sakura/45 border border-cozy-border text-[11px] font-medium text-cozy-cocoa disabled:bg-cozy-beige disabled:text-cozy-latte"
                  >
                    <Upload className="w-3.5 h-3.5 text-cozy-peach" />
                    导入 JSON 恢复
                  </button>
                </div>
              </div>
            </section>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
