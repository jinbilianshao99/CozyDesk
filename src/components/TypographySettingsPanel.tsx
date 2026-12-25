import { memo, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Check,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Type,
} from "lucide-react";
import {
  ALL_TYPOGRAPHY_TARGETS,
  DEFAULT_TYPOGRAPHY_SETTINGS,
  QUICK_COLOR_SWATCHES,
  TYPOGRAPHY_PRESETS,
  TYPOGRAPHY_TARGET_LABELS,
  buildModuleTypographyStyle,
  hasModuleOverride,
  normalizeOptionalHexColor,
  resolveModuleFontColors,
  getTextShadowCss,
  type CalendarHighlightColors,
  type ModuleFontColors,
  type TextShadowMode,
  type TypographyTargetId,
} from "../lib/typographyTypes";
import {
  computeDefaultLayouts,
  useJournalStore,
  type WidgetId,
} from "../stores/journalStore";

type PreviewBackdropId = "light" | "dark" | "vivid";
type DetailTabId = "modules" | "calendar";

const PREVIEW_BACKDROPS: ReadonlyArray<{
  id: PreviewBackdropId;
  label: string;
  bg: string;
}> = [
  {
    id: "light",
    label: "浅色壁纸",
    bg: "linear-gradient(135deg, #FDF6E9 0%, #F2DDD7 100%)",
  },
  {
    id: "dark",
    label: "深色壁纸",
    bg: "linear-gradient(135deg, #2B2433 0%, #4A3E54 100%)",
  },
  {
    id: "vivid",
    label: "彩底动态",
    bg: "linear-gradient(135deg, #3D5B78 0%, #8E5B6B 52%, #C98E7A 100%)",
  },
];

const SHADOW_MODES: ReadonlyArray<{
  id: TextShadowMode;
  label: string;
  hint: string;
}> = [
  { id: "none", label: "无描边", hint: "纯净手账纸面" },
  { id: "soft-light", label: "浅底柔光", hint: "配深色文字" },
  { id: "soft-dark", label: "深底柔光", hint: "配浅色文字" },
];

const MODULE_COLOR_FIELDS: ReadonlyArray<{
  key: keyof ModuleFontColors;
  label: string;
  desc: string;
}> = [
  { key: "primary", label: "主文字色", desc: "标题、正文、常规日期" },
  { key: "secondary", label: "次文字色", desc: "说明文字、农历、完成项" },
  { key: "accent", label: "强调色", desc: "月份、百分比、小装饰" },
];

const CALENDAR_COLOR_FIELDS: ReadonlyArray<{
  key: keyof CalendarHighlightColors;
  label: string;
  desc: string;
}> = [
  { key: "holiday", label: "法定节假日 & 「休」角标", desc: "节日名称与休假日期" },
  { key: "weekend", label: "周末（周六 / 日）", desc: "周末表头与普通双休日" },
  { key: "solarTerm", label: "二十四节气", desc: "立春、霜降等节气标签" },
  { key: "todayText", label: "「今日」日期文字", desc: "当天数字高亮颜色" },
  { key: "todayRing", label: "「今日」高亮圆环", desc: "当天格子边框与外圈" },
  { key: "workdayTag", label: "调休「班」角标", desc: "补班日左上角标记" },
];

const ColorFieldRow = memo(function ColorFieldRow({
  label,
  desc,
  value,
  isOverridden,
  canReset,
  onChange,
  onReset,
}: {
  label: string;
  desc: string;
  value: string;
  isOverridden?: boolean;
  canReset: boolean;
  onChange: (hex: string) => void;
  onReset: () => void;
}) {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const handleTextChange = (raw: string) => {
    const cleaned = raw.startsWith("#") ? raw : `#${raw}`;
    setDraft(cleaned.slice(0, 7).toUpperCase());
    const valid = normalizeOptionalHexColor(cleaned);
    if (valid) {
      onChange(valid);
    }
  };

  const handleBlur = () => {
    const valid = normalizeOptionalHexColor(draft);
    if (valid) {
      setDraft(valid);
      onChange(valid);
    } else {
      setDraft(value);
    }
  };

  return (
    <div className="rounded-xl bg-cozy-paper/85 border border-cozy-border/80 px-2.5 py-2 space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold text-cozy-cocoa flex items-center gap-1.5">
            <span>{label}</span>
            {isOverridden && (
              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-cozy-sakura/70 border border-cozy-peach/45 text-cozy-cocoa font-medium">
                已覆盖
              </span>
            )}
          </div>
          <div className="text-[10px] text-cozy-latte">{desc}</div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <input
            type="color"
            value={value}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            aria-label={`选择${label}`}
            className="w-7 h-7 rounded-lg border border-cozy-border bg-cozy-paper p-0.5 cursor-pointer"
          />
          <input
            type="text"
            value={draft}
            onChange={(e) => handleTextChange(e.target.value)}
            onBlur={handleBlur}
            maxLength={7}
            aria-label={`${label}色值`}
            className="w-[74px] rounded-lg bg-cozy-beige/60 border border-cozy-border px-2 py-1 text-[11px] font-mono text-cozy-cocoa focus:outline-none focus:border-cozy-peach select-text"
          />
          <button
            type="button"
            disabled={!canReset}
            onClick={onReset}
            title="还原此项颜色"
            aria-label={`还原${label}`}
            className="w-6 h-6 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border flex items-center justify-center text-cozy-latte hover:text-cozy-cocoa disabled:opacity-35 disabled:cursor-default transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-wrap">
        {QUICK_COLOR_SWATCHES.map((swatch) => {
          const active = swatch.hex.toUpperCase() === value.toUpperCase();
          return (
            <button
              key={swatch.hex}
              type="button"
              onClick={() => onChange(swatch.hex)}
              title={`${swatch.label} (${swatch.hex})`}
              aria-label={`${label}设为${swatch.label}`}
              className={`w-4 h-4 rounded-full border transition-transform ${
                active
                  ? "border-cozy-peach ring-2 ring-cozy-peach/55 scale-110"
                  : "border-cozy-border hover:scale-110"
              }`}
              style={{ backgroundColor: swatch.hex }}
            />
          );
        })}
      </div>
    </div>
  );
});

export const TypographySettingsPanel = memo(function TypographySettingsPanel({
  focusModule,
}: {
  focusModule: TypographyTargetId | "global";
}) {
  const typography = useJournalStore((state) => state.typography);
  const layouts = useJournalStore((state) => state.layouts);
  const quoteOpacity = useJournalStore((state) => state.quote.opacity);
  const updateWidgetLayout = useJournalStore(
    (state) => state.updateWidgetLayout,
  );
  const updateQuote = useJournalStore((state) => state.updateQuote);
  const updateGlobalTypography = useJournalStore(
    (state) => state.updateGlobalTypography,
  );
  const updateModuleTypography = useJournalStore(
    (state) => state.updateModuleTypography,
  );
  const resetModuleTypography = useJournalStore(
    (state) => state.resetModuleTypography,
  );
  const updateCalendarHighlights = useJournalStore(
    (state) => state.updateCalendarHighlights,
  );
  const resetCalendarHighlights = useJournalStore(
    (state) => state.resetCalendarHighlights,
  );
  const applyTypographyPreset = useJournalStore(
    (state) => state.applyTypographyPreset,
  );
  const resetAllTypography = useJournalStore(
    (state) => state.resetAllTypography,
  );

  const [scope, setScope] = useState<TypographyTargetId | "global">(
    focusModule,
  );
  const [detailTab, setDetailTab] = useState<DetailTabId>("modules");
  const [previewBackdrop, setPreviewBackdrop] =
    useState<PreviewBackdropId>("vivid");

  useEffect(() => {
    setScope(focusModule);
    if (focusModule !== "global") {
      setDetailTab("modules");
    }
  }, [focusModule]);

  const effectiveLayouts = useMemo(
    () =>
      layouts ??
      computeDefaultLayouts(
        typeof window !== "undefined" ? window.innerWidth : 1920,
        typeof window !== "undefined" ? window.innerHeight : 1080,
      ),
    [layouts],
  );

  const overriddenTargets = useMemo(
    () =>
      ALL_TYPOGRAPHY_TARGETS.filter((t) =>
        hasModuleOverride(typography.modules[t]),
      ),
    [typography.modules],
  );

  const activeOverride =
    scope === "global" ? undefined : typography.modules[scope];
  const resolvedColors = resolveModuleFontColors(
    typography.global,
    activeOverride,
  );

  const activeSurfaceAlpha =
    scope === "global"
      ? 0.45
      : scope === "quote"
        ? quoteOpacity
        : effectiveLayouts[scope as WidgetId].opacity;

  const previewTarget: TypographyTargetId =
    scope === "global" ? "calendar" : scope;
  const previewStyle = useMemo(
    () =>
      buildModuleTypographyStyle({
        target: "calendar",
        global: typography.global,
        textShadow: typography.textShadow,
        override: activeOverride,
        calendar: typography.calendar,
        surfaceAlpha: activeSurfaceAlpha,
      }),
    [
      typography.global,
      typography.textShadow,
      typography.calendar,
      activeOverride,
      activeSurfaceAlpha,
    ],
  );

  const activeBackdropBg =
    PREVIEW_BACKDROPS.find((b) => b.id === previewBackdrop)?.bg ??
    PREVIEW_BACKDROPS[0].bg;

  const matchedPresetId = useMemo(() => {
    const found = TYPOGRAPHY_PRESETS.find(
      (p) =>
        p.global.primary === typography.global.primary &&
        p.global.secondary === typography.global.secondary &&
        p.global.accent === typography.global.accent &&
        p.textShadow === typography.textShadow &&
        p.calendar.holiday === typography.calendar.holiday &&
        p.calendar.weekend === typography.calendar.weekend &&
        p.calendar.solarTerm === typography.calendar.solarTerm &&
        p.calendar.todayText === typography.calendar.todayText &&
        p.calendar.todayRing === typography.calendar.todayRing &&
        p.calendar.workdayTag === typography.calendar.workdayTag,
    );
    return found?.id ?? null;
  }, [typography]);

  const handleModuleAlphaChange = (nextOpacity: number) => {
    if (scope === "global") return;
    if (scope === "quote") {
      updateQuote({ opacity: nextOpacity });
    } else {
      updateWidgetLayout(scope as WidgetId, { opacity: nextOpacity });
    }
  };

  const handleClearAllOverrides = () => {
    for (const target of overriddenTargets) {
      resetModuleTypography(target);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* 1. Live Preview Card */}
      <section className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-cozy-peach" />
            实时效果预览（
            {scope === "global"
              ? "全局默认 · 45% 背景参考"
              : `${TYPOGRAPHY_TARGET_LABELS[scope]} · ${Math.round(activeSurfaceAlpha * 100)}% 背景`}
            ）
          </div>
          <div className="flex items-center rounded-lg bg-cozy-beige p-0.5 border border-cozy-border text-[10px]">
            {PREVIEW_BACKDROPS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreviewBackdrop(item.id)}
                className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                  previewBackdrop === item.id
                    ? "bg-cozy-peach text-cozy-paper shadow-sm"
                    : "text-cozy-latte hover:text-cozy-cocoa"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div
          className="rounded-2xl p-3 border border-cozy-border transition-all"
          style={{ background: activeBackdropBg }}
        >
          <div
            className="cozy-widget-surface cozy-paper-card p-3 space-y-2.5"
            style={previewStyle}
          >
            <div className="relative z-10 flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span
                  className="font-display text-lg font-semibold leading-none"
                  style={{ color: "var(--cozy-mod-accent, var(--cozy-peach))" }}
                >
                  {previewTarget === "calendar"
                    ? "12月"
                    : TYPOGRAPHY_TARGET_LABELS[previewTarget]}
                </span>
                <span className="text-xs font-semibold text-cozy-cocoa">
                  主文字清晰度示例
                </span>
              </div>
              <span className="text-[11px] text-cozy-latte">
                次文字 · 农历初一 · 已完成
              </span>
            </div>

            <div className="relative z-10 grid grid-cols-6 gap-1.5 text-center">
              <div className="rounded-xl bg-cozy-paper/75 border border-cozy-border px-1 py-1.5">
                <div className="font-display text-xs font-semibold text-cozy-cocoa">
                  14
                </div>
                <div className="text-[9px] text-cozy-latte">常规</div>
              </div>
              <div className="rounded-xl bg-cozy-paper/75 border border-cozy-border px-1 py-1.5">
                <div
                  className="font-display text-xs font-semibold"
                  style={{ color: "var(--cozy-cal-weekend)" }}
                >
                  19
                </div>
                <div className="text-[9px] text-cozy-latte">周末</div>
              </div>
              <div className="rounded-xl bg-cozy-paper/75 border border-cozy-border px-1 py-1.5">
                <div className="font-display text-xs font-semibold text-cozy-cocoa">
                  21
                </div>
                <div
                  className="text-[9px] font-semibold"
                  style={{ color: "var(--cozy-cal-solar)" }}
                >
                  冬至
                </div>
              </div>
              <div className="relative rounded-xl bg-cozy-paper/75 border border-cozy-border px-1 py-1.5">
                <span
                  className="absolute top-0.5 left-1 text-[8px] font-bold"
                  style={{ color: "var(--cozy-cal-holiday)" }}
                >
                  休
                </span>
                <div
                  className="font-display text-xs font-semibold"
                  style={{ color: "var(--cozy-cal-holiday)" }}
                >
                  01
                </div>
                <div
                  className="text-[9px] font-medium"
                  style={{ color: "var(--cozy-cal-holiday)" }}
                >
                  元旦
                </div>
              </div>
              <div className="relative rounded-xl bg-cozy-paper/75 border border-cozy-border px-1 py-1.5">
                <span
                  className="absolute top-0.5 left-1 text-[8px] font-bold"
                  style={{ color: "var(--cozy-cal-workday)" }}
                >
                  班
                </span>
                <div className="font-display text-xs font-semibold text-cozy-cocoa">
                  04
                </div>
                <div className="text-[9px] text-cozy-latte">调休</div>
              </div>
              <div
                className="rounded-xl bg-cozy-sakura/55 border px-1 py-1.5"
                style={{
                  borderColor: "var(--cozy-cal-today-ring)",
                  boxShadow: "0 0 0 2px var(--cozy-cal-today-ring)",
                }}
              >
                <div
                  className="font-display text-xs font-semibold"
                  style={{ color: "var(--cozy-cal-today-text)" }}
                >
                  25
                </div>
                <div className="text-[9px] text-cozy-latte">今日</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. One-click Scene Presets */}
      <section className="space-y-2 border-t border-cozy-border/70 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
            <Type className="w-3.5 h-3.5 text-cozy-peach" />
            一键场景配色（同步字色、节假日与柔光）
          </h3>
          <div className="flex items-center gap-1.5">
            {overriddenTargets.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllOverrides}
                className="px-2 py-0.5 rounded-lg bg-cozy-sakura/55 hover:bg-cozy-sakura border border-cozy-peach/45 text-[10px] font-medium text-cozy-cocoa transition-colors"
              >
                清除 {overriddenTargets.length} 项单模块覆盖
              </button>
            )}
            <button
              type="button"
              onClick={resetAllTypography}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border text-[10px] text-cozy-cocoa transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              重置全部默认
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {TYPOGRAPHY_PRESETS.map((preset) => {
            const active = matchedPresetId === preset.id;
            const shadowCss = getTextShadowCss(preset.textShadow);
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyTypographyPreset(preset.id, false)}
                className={`rounded-xl border p-1.5 text-left transition-all ${
                  active
                    ? "border-cozy-peach ring-2 ring-cozy-peach/35 bg-cozy-sakura/30"
                    : "border-cozy-border hover:border-cozy-peach/60 bg-cozy-beige/40"
                }`}
              >
                <div
                  className="h-10 rounded-lg border border-cozy-border/60 mb-1.5 px-2 flex items-center justify-between"
                  style={{ background: preset.previewBg }}
                >
                  <span
                    className="font-display text-sm font-semibold"
                    style={{
                      color: preset.global.primary,
                      textShadow: shadowCss,
                    }}
                  >
                    Aa
                  </span>
                  <div
                    className="flex items-center gap-1.5 text-[10px] font-bold"
                    style={{ textShadow: shadowCss }}
                  >
                    <span style={{ color: preset.calendar.holiday }}>休</span>
                    <span style={{ color: preset.calendar.solarTerm }}>节</span>
                    <span style={{ color: preset.calendar.todayText }}>今</span>
                  </div>
                </div>
                <div className="text-[11px] font-semibold text-cozy-cocoa flex items-center justify-between">
                  <span>{preset.name}</span>
                  {active && <Check className="w-3 h-3 text-cozy-coral" />}
                </div>
                <div className="text-[10px] text-cozy-latte truncate">
                  {preset.desc}
                </div>
              </button>
            );
          })}
        </div>

        {overriddenTargets.length > 0 && (
          <p className="text-[10px] text-cozy-latte">
            提示：切换场景配色不会覆盖您为单个模块设置的独立字色；如需全部统一，请点击右上角「清除单模块覆盖」。
          </p>
        )}
      </section>

      {/* 3. Text Shadow Readability */}
      <section className="rounded-xl bg-cozy-beige/45 border border-cozy-border px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-semibold text-cozy-cocoa">
            文字可读性柔光描边
          </div>
          <div className="text-[10px] text-cozy-latte">
            降低背景透明度配动态壁纸时，开启柔光可显著防止文字被画面吞没
          </div>
        </div>
        <div className="flex items-center rounded-lg bg-cozy-paper p-0.5 border border-cozy-border text-[10px]">
          {SHADOW_MODES.map((item) => (
            <button
              key={item.id}
              type="button"
              title={item.hint}
              onClick={() => updateGlobalTypography({ textShadow: item.id })}
              className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                typography.textShadow === item.id
                  ? "bg-cozy-peach text-cozy-paper shadow-sm"
                  : "text-cozy-latte hover:text-cozy-cocoa"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* 4. Detail Sub-tabs */}
      <section className="space-y-2.5 border-t border-cozy-border/70 pt-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center rounded-xl bg-cozy-beige p-0.5 border border-cozy-border text-[11px]">
            <button
              type="button"
              onClick={() => setDetailTab("modules")}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg font-medium transition-colors ${
                detailTab === "modules"
                  ? "bg-cozy-peach text-cozy-paper shadow-sm"
                  : "text-cozy-latte hover:text-cozy-cocoa"
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              模块字体配色
            </button>
            <button
              type="button"
              onClick={() => setDetailTab("calendar")}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-lg font-medium transition-colors ${
                detailTab === "calendar"
                  ? "bg-cozy-peach text-cozy-paper shadow-sm"
                  : "text-cozy-latte hover:text-cozy-cocoa"
              }`}
            >
              <CalendarDays className="w-3 h-3" />
              月历节假日高亮
            </button>
          </div>

          {detailTab === "calendar" && (
            <button
              type="button"
              onClick={resetCalendarHighlights}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border text-[10px] text-cozy-cocoa transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              恢复月历默认高亮
            </button>
          )}
        </div>

        {detailTab === "modules" ? (
          <div className="space-y-2.5">
            {/* Scope Selector Pills */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setScope("global")}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                  scope === "global"
                    ? "bg-cozy-peach text-cozy-paper border-cozy-peach shadow-sm"
                    : "bg-cozy-paper border-cozy-border text-cozy-cocoa hover:bg-cozy-sakura/40"
                }`}
              >
                全局默认
              </button>
              {ALL_TYPOGRAPHY_TARGETS.map((target) => {
                const selected = scope === target;
                const customized = hasModuleOverride(
                  typography.modules[target],
                );
                return (
                  <button
                    key={target}
                    type="button"
                    onClick={() => setScope(target)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                      selected
                        ? "bg-cozy-peach text-cozy-paper border-cozy-peach shadow-sm"
                        : "bg-cozy-paper border-cozy-border text-cozy-cocoa hover:bg-cozy-sakura/40"
                    }`}
                  >
                    <span>{TYPOGRAPHY_TARGET_LABELS[target]}</span>
                    {customized && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          selected ? "bg-cozy-paper" : "bg-cozy-peach"
                        }`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Per-module status + background opacity */}
            {scope !== "global" && (
              <div className="rounded-xl bg-cozy-beige/50 border border-cozy-border px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="font-semibold text-cozy-cocoa">
                    {TYPOGRAPHY_TARGET_LABELS[scope]}
                  </span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded-full border ${
                      hasModuleOverride(activeOverride)
                        ? "bg-cozy-sakura/65 border-cozy-peach/45 text-cozy-cocoa"
                        : "bg-cozy-paper border-cozy-border text-cozy-latte"
                    }`}
                  >
                    {hasModuleOverride(activeOverride)
                      ? "已独立自定义"
                      : "跟随全局"}
                  </span>
                  {hasModuleOverride(activeOverride) && (
                    <button
                      type="button"
                      onClick={() => resetModuleTypography(scope)}
                      className="text-[10px] text-cozy-coral hover:underline"
                    >
                      恢复跟随全局
                    </button>
                  )}
                </div>

                <label
                  className="flex items-center gap-2 text-[11px] text-cozy-latte"
                  title="仅淡化卡片背景纸张，文字保持 100% 清晰"
                >
                  <span>背景透明度</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(activeSurfaceAlpha * 100)}
                    onChange={(e) =>
                      handleModuleAlphaChange(Number(e.target.value) / 100)
                    }
                    className="w-24 accent-[#E8989A] cursor-pointer"
                  />
                  <span className="w-9 text-right font-display text-cozy-cocoa">
                    {Math.round(activeSurfaceAlpha * 100)}%
                  </span>
                </label>
              </div>
            )}

            {/* 3 Color Fields */}
            <div className="space-y-2">
              {MODULE_COLOR_FIELDS.map((field) => {
                const isOverridden =
                  scope !== "global" &&
                  Boolean(activeOverride?.[field.key]);
                const value =
                  scope === "global"
                    ? typography.global[field.key]
                    : resolvedColors[field.key];
                const canReset =
                  scope === "global"
                    ? value !== DEFAULT_TYPOGRAPHY_SETTINGS.global[field.key]
                    : isOverridden;

                return (
                  <ColorFieldRow
                    key={`${scope}-${field.key}`}
                    label={field.label}
                    desc={field.desc}
                    value={value}
                    isOverridden={isOverridden}
                    canReset={canReset}
                    onChange={(hex) => {
                      if (scope === "global") {
                        updateGlobalTypography({ [field.key]: hex });
                      } else {
                        updateModuleTypography(scope, { [field.key]: hex });
                      }
                    }}
                    onReset={() => {
                      if (scope === "global") {
                        updateGlobalTypography({
                          [field.key]:
                            DEFAULT_TYPOGRAPHY_SETTINGS.global[field.key],
                        });
                      } else {
                        updateModuleTypography(scope, {
                          [field.key]: undefined,
                        });
                      }
                    }}
                  />
                );
              })}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {CALENDAR_COLOR_FIELDS.map((field) => {
              const value = typography.calendar[field.key];
              const defVal = DEFAULT_TYPOGRAPHY_SETTINGS.calendar[field.key];
              return (
                <ColorFieldRow
                  key={field.key}
                  label={field.label}
                  desc={field.desc}
                  value={value}
                  canReset={value !== defVal}
                  onChange={(hex) =>
                    updateCalendarHighlights({ [field.key]: hex })
                  }
                  onReset={() =>
                    updateCalendarHighlights({ [field.key]: defVal })
                  }
                />
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
});
