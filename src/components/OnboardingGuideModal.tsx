import { memo, useCallback, useEffect, useId, useMemo, useState } from "react";
import {
  BookOpen,
  CalendarDays,
  CalendarHeart,
  Check,
  ChevronLeft,
  ChevronRight,
  CloudDownload,
  Coffee,
  EyeOff,
  HelpCircle,
  ImagePlus,
  Layers,
  LayoutGrid,
  ListTodo,
  Lock,
  MessageSquareQuote,
  MousePointerClick,
  NotebookPen,
  Palette,
  Power,
  ShieldCheck,
  Sparkles,
  Target,
  Unlock,
  X,
} from "lucide-react";
import { CALENDAR_STAMPS, CalendarStampSvg } from "./HandDrawnStickers";
import { useDesktopStore } from "../stores/desktopStore";
import {
  computeDefaultLayouts,
  useJournalStore,
  type MemoPaperTheme,
  type StickerStampId,
  type WidgetId,
} from "../stores/journalStore";

type GuideTab = "tour" | "reference";
type CoreDemoTab = "calendar" | "todo" | "progress" | "memo";
type SpotlightTargetId = "topbar" | "quote" | WidgetId;

interface SpotlightRect {
  x: number;
  y: number;
  w: number;
  h: number;
  vw: number;
  vh: number;
}

const SPOTLIGHT_PAD = 8;
const TOTAL_STEPS = 6;

const STEP_META: ReadonlyArray<{
  title: string;
  short: string;
}> = [
  { title: "欢迎来到 CozyDesk", short: "初识" },
  { title: "顶部控制栏与防迷路提示", short: "控制栏" },
  { title: "四大核心手账卡片演示", short: "卡片" },
  { title: "每日语录与自由拖拽排版", short: "排版" },
  { title: "动态壁纸库与隐藏治愈小组件", short: "壁纸" },
  { title: "托盘、在线更新与数据安全", short: "收尾" },
];

const CORE_DEMO_TABS: ReadonlyArray<{
  id: CoreDemoTab;
  label: string;
  targetLabel: string;
  icon: typeof CalendarDays;
}> = [
  {
    id: "calendar",
    label: "月历打卡",
    targetLabel: "月历卡片",
    icon: CalendarDays,
  },
  {
    id: "todo",
    label: "待办清单",
    targetLabel: "待办清单卡片",
    icon: ListTodo,
  },
  {
    id: "progress",
    label: "计划进度",
    targetLabel: "计划进度卡片",
    icon: Target,
  },
  {
    id: "memo",
    label: "便利贴备忘",
    targetLabel: "便利贴备忘卡片",
    icon: NotebookPen,
  },
];

const STAR_PATH =
  "M12 2.6 L14.9 8.6 L21.5 9.5 L16.7 14.1 L17.9 20.6 L12 17.5 L6.1 20.6 L7.3 14.1 L2.5 9.5 L9.1 8.6 Z";

const DEMO_MEMO_THEMES: ReadonlyArray<{
  id: MemoPaperTheme;
  label: string;
  bgClass: string;
  borderClass: string;
}> = [
  {
    id: "cream",
    label: "奶油白",
    bgClass: "bg-cozy-paper",
    borderClass: "border-cozy-border",
  },
  {
    id: "sakura",
    label: "樱花粉",
    bgClass: "bg-cozy-sakura-paper",
    borderClass: "border-cozy-sakura-border",
  },
  {
    id: "mint",
    label: "薄荷绿",
    bgClass: "bg-cozy-mint",
    borderClass: "border-cozy-mint-border",
  },
];

const REFERENCE_GROUPS: ReadonlyArray<{
  title: string;
  icon: typeof Sparkles;
  items: ReadonlyArray<{ name: string; desc: string }>;
}> = [
  {
    title: "桌面分层与交互",
    icon: Layers,
    items: [
      {
        name: "Win + D 常驻桌面",
        desc: "窗口贴附于桌面底层，不占任务栏与 Alt+Tab，按 Win+D 返回桌面时依然可见可交互。",
      },
      {
        name: "左侧 35% 图标保护区",
        desc: "默认卡片排布在右侧 65%，空白透明区域可自动点穿到桌面快捷方式。",
      },
      {
        name: "手动穿透模式（开穿透）",
        desc: "开启后桌面上的所有选项和按钮都无法选中，需在 Windows 屏幕右下角状态栏（系统托盘）找到 CozyDesk 图标，鼠标右键点击选择「关闭穿透模式」后才可修改。",
      },
      {
        name: "重新贴底按钮",
        desc: "若资源管理器重启或分辨率变化导致层级异常，可点顶部叠层图标或托盘菜单恢复。",
      },
    ],
  },
  {
    title: "核心与拓展小组件",
    icon: LayoutGrid,
    items: [
      {
        name: "月历（CalendarWidget）",
        desc: "支持农历、节气、法定节假日「休/班」角标，跨零点自动刷新「今日」，单击任意日期贴印章与备忘，并统计本月打卡天数。",
      },
      {
        name: "待办清单（TodoWidget）",
        desc: "分「今日 / 长期」双标签，回车快速添加，双击事项即可原地编辑，勾选自动沉底并支持一键清理已完成。",
      },
      {
        name: "计划进度（ProgressWidget）",
        desc: "5 色分类圆点 + 5 颗可点半星/整星评分，支持内联新增、编辑与删除。",
      },
      {
        name: "便利贴备忘（MemoWidget）",
        desc: "多便签切换与并排对比，奶油白/樱花粉/薄荷绿三色纸张，打字顺滑防抖、失焦自动保存。",
      },
      {
        name: "拓展：热可可番茄钟 & 重要倒数日",
        desc: "默认收纳在「壁纸与设置」中，按需开启。番茄钟结束时自动发送柔和系统通知，倒数日跨日自动刷新天数。",
      },
    ],
  },
  {
    title: "壁纸、粒子与语录",
    icon: Palette,
    items: [
      {
        name: "4 种壁纸模式",
        desc: "内置 3 套暖系预设、data/ 目录内置静态/动态壁纸库、本地图片/视频导入与原生透明模式。",
      },
      {
        name: "自定义字体颜色与月历高亮",
        desc: "设置内「字体与配色」提供 6 套一键场景配色、文字柔光描边、单模块字色覆盖与节假日/周末/节气/今日独立高亮。",
      },
      {
        name: "动态壁纸与全屏自动休眠",
        desc: "支持 MP4/WebM 静音循环视频；检测到全屏游戏/视频时自动暂停动态壁纸与粒子动效。",
      },
      {
        name: "同步 Windows 系统壁纸",
        desc: "使用内置或自定义静态图（PNG/JPG/BMP）时，可一键或自动同步为系统桌面壁纸。",
      },
      {
        name: "每日治愈语录",
        desc: "左上角 24 条短句每日轮换，双击即可自定义内容、恢复默认或隐藏。",
      },
    ],
  },
  {
    title: "排版、托盘、更新与备份",
    icon: ShieldCheck,
    items: [
      {
        name: "自由拖拽排版",
        desc: "点击「解锁排版」即可 16px 网格吸附拖拽缩放、调整卡片背景透明度（0%–100%，仅背景透明而文字常亮）、点击「字色」快捷调色与显隐。",
      },
      {
        name: "系统托盘菜单",
        desc: "右键右下角托盘图标可关闭穿透模式、解锁排版、开关粒子、检查更新、打开设置/教程或退出应用。",
      },
      {
        name: "GitHub Releases 在线更新",
        desc: "无需自建服务器，启动静默检查新版本；支持 SHA-256 完整性校验、可选 HTTPS 国内加速镜像与一键覆盖升级，手账数据完整保留。",
      },
      {
        name: "开机自启与 JSON 备份",
        desc: "数据自动防抖保存至 %APPDATA%\\CozyDesk\\store.json，设置面板支持开机自启与一键导出/恢复 JSON。",
      },
    ],
  },
];

const FAQ_LIST: ReadonlyArray<{ q: string; a: string }> = [
  {
    q: "怎么查找写过的内容、回顾这一周？",
    a: "点击顶栏「搜索与周览」，或在手账窗口按 Ctrl+K。输入关键词查找待办、便签、月历、日程、计划和倒数日。切换到「周览」可按天查看记录、完成任务或复制周报。搜索内容仅在本次打开时使用。",
  },
  {
    q: "开启穿透后，桌面的按钮和选项都无法选中，怎么恢复修改？",
    a: "开启穿透（透视）后，整个桌面手账层会忽略鼠标点击，所有选项都无法直接选中。请在 Windows 屏幕右下角任务栏状态栏（系统托盘，若折叠请先点击「^」向上箭头）找到 CozyDesk 图标，鼠标右键点击并选择「关闭穿透模式」后才可继续修改（右键直接选择「壁纸与外观设置」、「检查更新」或「使用教程与功能介绍」也会自动帮您关闭穿透）。",
  },
  {
    q: "如何在线更新到最新版本？更新会覆盖我的手账记录吗？",
    a: "CozyDesk 会直接通过 GitHub Releases 检查新版本（也可在「壁纸与设置 → 组件与系统」或右键托盘「检查更新」手动触发）。下载安装包后会自动执行 SHA-256 哈希校验并一键覆盖升级；您的全部打卡、待办、计划、便签与配色保存在 %APPDATA%\\CozyDesk\\store.json，覆盖升级不会丢失数据。若国内直连较慢，可在更新面板配置 HTTPS 加速镜像前缀，或点「浏览器打开下载页」手动下载。",
  },
  {
    q: "壁纸色调与模块字色相近，或调低透明度后文字不够显眼怎么办？",
    a: "现在调低卡片透明度（0%–100%）只会淡化纸张背景，文字始终保持 100% 清晰。您还可以打开「壁纸与设置 → 字体与配色」（或解锁排版后点卡片顶栏「字色」按钮），一键套用「星夜霜白 / 浓咖醒目」等场景配色、开启「浅底/深底柔光描边」，并为月历节假日、周末、节气与「今日」单独指定醒目高亮色。",
  },
  {
    q: "任务栏里找不到 CozyDesk 图标，怎么退出或重启？",
    a: "CozyDesk 为了不打扰日常工作，默认隐藏了任务栏和 Alt+Tab 图标。请在屏幕右下角系统托盘（可能折叠在「^」箭头里）右键点击 CozyDesk 图标，即可选择「退出应用」。",
  },
  {
    q: "怎么导入自己的动态视频壁纸或增删内置壁纸？",
    a: "打开「壁纸与设置」后点击「导入图片/视频」即可选择本地 PNG/JPG/WebP 或 MP4/WebM 文件（自动隔离保存）；也可以往安装目录的 data/ 文件夹放入素材后点击刷新。",
  },
  {
    q: "壁纸偶尔遮挡桌面图标或层级异常怎么办？",
    a: "请先确认系统视觉效果已开启「在窗口内显示动画控件和元素」，再点击顶部栏最右侧的叠层图标（或托盘菜单「重新贴合桌面底层」）即可重新挂载到桌面图标下方。",
  },
  {
    q: "重装软件或换电脑会丢失手账记录吗？",
    a: "所有打卡、待办、计划、便签与排版均保存在 %APPDATA%\\CozyDesk\\store.json。建议定期在「壁纸与设置 → 数据安全」中点击「导出 JSON 备份」，换机后一键恢复即可。",
  },
];

function roundedRectSubpath(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): string {
  const cr = Math.max(0, Math.min(r, w / 2, h / 2));
  return [
    `M ${x + cr} ${y}`,
    `H ${x + w - cr}`,
    `A ${cr} ${cr} 0 0 1 ${x + w} ${y + cr}`,
    `V ${y + h - cr}`,
    `A ${cr} ${cr} 0 0 1 ${x + w - cr} ${y + h}`,
    `H ${x + cr}`,
    `A ${cr} ${cr} 0 0 1 ${x} ${y + h - cr}`,
    `V ${y + cr}`,
    `A ${cr} ${cr} 0 0 1 ${x + cr} ${y}`,
    "Z",
  ].join(" ");
}

const DemoStarRating = memo(function DemoStarRating() {
  const clipBaseId = useId();
  const [stars, setStars] = useState(3.5);

  return (
    <div className="rounded-xl bg-cozy-beige/55 border border-cozy-border px-3 py-2 flex items-center justify-between gap-2">
      <div className="flex items-center gap-2 min-w-0">
        <span className="w-2.5 h-2.5 rounded-full bg-cozy-peach shrink-0" />
        <span className="text-xs font-medium text-cozy-cocoa truncate">
          试着点一点星星左/右半边
        </span>
      </div>
      <div className="flex items-center gap-0.5 shrink-0">
        {[1, 2, 3, 4, 5].map((idx) => {
          const fill = Math.max(0, Math.min(1, stars - (idx - 1)));
          const isFull = fill >= 1;
          const isHalf = fill >= 0.5 && fill < 1;
          const clipId = `${clipBaseId}-${idx}`;
          return (
            <div key={idx} className="relative w-5 h-5 select-none">
              <svg
                viewBox="0 0 24 24"
                className="w-5 h-5 pointer-events-none"
                aria-hidden="true"
              >
                <defs>
                  <clipPath id={clipId}>
                    <rect x="0" y="0" width="12" height="24" />
                  </clipPath>
                </defs>
                <path
                  d={STAR_PATH}
                  fill="#FDF6E9"
                  stroke={fill > 0 ? "#D4A84E" : "#E5CFC2"}
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
                {isHalf && (
                  <path
                    d={STAR_PATH}
                    fill="#F6D574"
                    stroke="#D4A84E"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    clipPath={`url(#${clipId})`}
                  />
                )}
                {isFull && (
                  <path
                    d={STAR_PATH}
                    fill="#F6D574"
                    stroke="#D4A84E"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
              <button
                type="button"
                aria-label={`演示设为 ${idx - 0.5} 星`}
                onClick={() =>
                  setStars((prev) => (prev === idx - 0.5 ? idx - 1 : idx - 0.5))
                }
                className="absolute inset-y-0 left-0 w-1/2 cursor-pointer"
              />
              <button
                type="button"
                aria-label={`演示设为 ${idx} 星`}
                onClick={() =>
                  setStars((prev) => (prev === idx ? idx - 0.5 : idx))
                }
                className="absolute inset-y-0 right-0 w-1/2 cursor-pointer"
              />
            </div>
          );
        })}
        <span className="font-display text-[11px] font-semibold text-cozy-peach w-6 text-right ml-0.5">
          {stars}
        </span>
      </div>
    </div>
  );
});

const OnboardingGuideContent = memo(function OnboardingGuideContent({
  onClose,
}: {
  onClose: () => void;
}) {
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const toggleLayoutLocked = useDesktopStore(
    (state) => state.toggleLayoutLocked,
  );
  const setSettingsOpen = useDesktopStore((state) => state.setSettingsOpen);
  const openSettingsAt = useDesktopStore((state) => state.openSettingsAt);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);

  const layouts = useJournalStore((state) => state.layouts);
  const updateWidgetLayout = useJournalStore(
    (state) => state.updateWidgetLayout,
  );
  const setOnboardingCompleted = useJournalStore(
    (state) => state.setOnboardingCompleted,
  );

  const [activeTab, setActiveTab] = useState<GuideTab>("tour");
  const [step, setStep] = useState(0);
  const [demoTab, setDemoTab] = useState<CoreDemoTab>("calendar");
  const [demoStamp, setDemoStamp] = useState<StickerStampId>("heart");
  const [demoMemoTheme, setDemoMemoTheme] = useState<MemoPaperTheme>("cream");
  const [demoTodoDone, setDemoTodoDone] = useState(false);
  const [spotlightRect, setSpotlightRect] = useState<SpotlightRect | null>(
    null,
  );

  const targetMeta = useMemo((): {
    id: SpotlightTargetId;
    label: string;
  } | null => {
    if (activeTab !== "tour") return null;
    switch (step) {
      case 1:
        return { id: "topbar", label: "顶部控制栏" };
      case 2: {
        const tab = CORE_DEMO_TABS.find((t) => t.id === demoTab);
        return { id: demoTab, label: tab?.targetLabel ?? "核心手账卡片" };
      }
      case 3:
        return { id: "quote", label: "每日治愈语录贴片" };
      default:
        return null;
    }
  }, [activeTab, step, demoTab]);

  useEffect(() => {
    if (!targetMeta) {
      setSpotlightRect(null);
      return;
    }

    const measure = () => {
      const el = document.querySelector<HTMLElement>(
        `[data-cozy-guide-target="${targetMeta.id}"]`,
      );
      if (!el) {
        setSpotlightRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        setSpotlightRect(null);
        return;
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const x = Math.max(4, r.left - SPOTLIGHT_PAD);
      const y = Math.max(4, r.top - SPOTLIGHT_PAD);
      const right = Math.min(vw - 4, r.right + SPOTLIGHT_PAD);
      const bottom = Math.min(vh - 4, r.bottom + SPOTLIGHT_PAD);
      setSpotlightRect({
        x,
        y,
        w: Math.max(1, right - x),
        h: Math.max(1, bottom - y),
        vw,
        vh,
      });
    };

    const rafId = window.requestAnimationFrame(measure);
    window.addEventListener("resize", measure);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", measure);
    };
  }, [targetMeta]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }
      if (activeTab !== "tour") return;
      if (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (event.key === "ArrowRight") {
        setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1));
      } else if (event.key === "ArrowLeft") {
        setStep((s) => Math.max(0, s - 1));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeTab, onClose]);

  const effectiveLayouts = useMemo(
    () =>
      layouts ??
      computeDefaultLayouts(
        typeof window !== "undefined" ? window.innerWidth : 1920,
        typeof window !== "undefined" ? window.innerHeight : 1080,
      ),
    [layouts],
  );

  const handleUnlockLayoutNow = () => {
    setOnboardingCompleted(true);
    onClose();
    if (layoutLocked) {
      void toggleLayoutLocked(false);
    }
    recordInteraction("教程：开启自由排版体验");
  };

  const handleOpenSettingsNow = () => {
    setOnboardingCompleted(true);
    setSettingsOpen(true);
    recordInteraction("教程：前往壁纸与设置");
  };

  const handleOpenTypographyNow = () => {
    setOnboardingCompleted(true);
    openSettingsAt("typography", "global");
    recordInteraction("教程：前往字体与配色");
  };

  const handleEnableWidget = (id: "pomodoro" | "countdown", label: string) => {
    updateWidgetLayout(id, { visible: true });
    recordInteraction(`教程：开启${label}`);
  };

  const cardAnchorClass = useMemo(() => {
    if (!targetMeta || !spotlightRect) {
      return "inset-0 flex items-center justify-center p-4";
    }
    if (targetMeta.id === "topbar") {
      return "fixed top-24 left-1/2 -translate-x-1/2 w-[min(560px,calc(100vw-2rem))]";
    }
    if (targetMeta.id === "quote") {
      return "fixed right-8 top-1/2 -translate-y-1/2 w-[min(440px,calc(100vw-3rem))]";
    }
    return "fixed left-6 top-1/2 -translate-y-1/2 w-[min(420px,calc(100vw-3rem))]";
  }, [targetMeta, spotlightRect]);

  const isCentered = !targetMeta || !spotlightRect;
  const activeMemoStyle =
    DEMO_MEMO_THEMES.find((t) => t.id === demoMemoTheme) ?? DEMO_MEMO_THEMES[0];

  const backdropPath = useMemo(() => {
    if (!spotlightRect) return "";
    return `M 0 0 H ${spotlightRect.vw} V ${spotlightRect.vh} H 0 Z ${roundedRectSubpath(
      spotlightRect.x,
      spotlightRect.y,
      spotlightRect.w,
      spotlightRect.h,
      20,
    )}`;
  }, [spotlightRect]);

  const badgeTop = spotlightRect
    ? spotlightRect.y > 40
      ? spotlightRect.y - 30
      : Math.min(spotlightRect.vh - 34, spotlightRect.y + spotlightRect.h + 10)
    : 0;
  const badgeLeft = spotlightRect
    ? Math.max(12, Math.min(spotlightRect.vw - 180, spotlightRect.x))
    : 0;

  return (
    <div
      onClick={onClose}
      className="cozy-fade-in fixed inset-0 z-50"
    >
      {/* Translucent warm-cocoa overlay with optional live spotlight cutout */}
      {spotlightRect ? (
        <div className="pointer-events-none fixed inset-0">
          <svg
            width={spotlightRect.vw}
            height={spotlightRect.vh}
            className="fixed inset-0 w-full h-full"
            aria-hidden="true"
          >
            <path
              d={backdropPath}
              fill="rgba(92, 70, 56, 0.28)"
              fillRule="evenodd"
            />
          </svg>
          <div
            className="fixed rounded-[20px] border-2 border-dashed border-cozy-peach shadow-[0_0_0_4px_rgba(232,152,154,0.24)] transition-all duration-300"
            style={{
              left: spotlightRect.x,
              top: spotlightRect.y,
              width: spotlightRect.w,
              height: spotlightRect.h,
            }}
          />
          {targetMeta && (
            <span
              className="fixed inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-cozy-peach text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-all duration-300"
              style={{ left: badgeLeft, top: badgeTop }}
            >
              <Sparkles className="w-3 h-3" />
              正在高亮：{targetMeta.label}
            </span>
          )}
        </div>
      ) : (
        <div className="fixed inset-0 bg-cozy-cocoa/25 backdrop-blur-[2px]" />
      )}

      {/* Modal Card Wrapper */}
      <div className={isCentered ? `fixed ${cardAnchorClass}` : cardAnchorClass}>
        <div
          key={isCentered ? "centered" : "anchored"}
          onClick={(e) => e.stopPropagation()}
          className={`cozy-modal-enter w-full ${
            isCentered ? "max-w-[660px]" : ""
          } max-h-[82vh] overflow-y-auto rounded-[20px] bg-cozy-paper border-[1.5px] border-cozy-border shadow-journal p-5 flex flex-col gap-4`}
        >
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cozy-border/80 pb-3">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-cozy-sky/15 border border-cozy-sky/35 flex items-center justify-center shrink-0">
                <BookOpen className="w-4 h-4 text-cozy-sky" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-cozy-cocoa truncate">
                  CozyDesk 使用教程与功能介绍
                </h2>
                <p className="text-[11px] text-cozy-latte truncate">
                  {activeTab === "tour"
                    ? `第 ${step + 1} / ${TOTAL_STEPS} 步 · ${STEP_META[step].title}`
                    : "核心功能速查与常见问题解答"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="flex items-center rounded-lg bg-cozy-beige p-0.5 border border-cozy-border text-[11px]">
                <button
                  type="button"
                  onClick={() => setActiveTab("tour")}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    activeTab === "tour"
                      ? "bg-cozy-peach text-cozy-paper shadow-sm"
                      : "text-cozy-latte hover:text-cozy-cocoa"
                  }`}
                >
                  分步演示
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("reference")}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors ${
                    activeTab === "reference"
                      ? "bg-cozy-peach text-cozy-paper shadow-sm"
                      : "text-cozy-latte hover:text-cozy-cocoa"
                  }`}
                >
                  功能速查 & 问答
                </button>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="关闭使用教程"
                className="w-7 h-7 rounded-full hover:bg-cozy-beige flex items-center justify-center text-cozy-latte"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {activeTab === "tour" ? (
            <>
              {/* Step progress pills */}
              <div className="flex items-center gap-1.5 flex-wrap">
                {STEP_META.map((item, idx) => {
                  const active = idx === step;
                  const passed = idx < step;
                  return (
                    <button
                      key={item.short}
                      type="button"
                      onClick={() => setStep(idx)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors ${
                        active
                          ? "bg-cozy-peach text-cozy-paper border-cozy-peach shadow-sm"
                          : passed
                            ? "bg-cozy-mint border-cozy-mint-border text-cozy-cocoa"
                            : "bg-cozy-beige/55 border-cozy-border text-cozy-latte hover:text-cozy-cocoa"
                      }`}
                    >
                      <span>{idx + 1}</span>
                      <span>{item.short}</span>
                    </button>
                  );
                })}
              </div>

              {/* Step Body */}
              <div className="space-y-3 text-xs text-cozy-cocoa leading-relaxed">
                {step === 0 && (
                  <>
                    <p className="text-[13px]">
                      欢迎使用 <strong>CozyDesk（暖系手账桌面）</strong>
                      ！它常驻在您的 Windows
                      桌面底层，把日常日程、待办和动态壁纸融合成温柔的奶油色手账角落。
                    </p>

                    {/* Mini Desktop 3-zone schematic */}
                    <div className="rounded-2xl border border-cozy-border bg-cozy-beige/45 p-3">
                      <div className="text-[10px] font-semibold text-cozy-latte mb-2">
                        桌面三层结构示意
                      </div>
                      <div className="grid grid-cols-12 gap-2 h-28">
                        <div className="col-span-4 rounded-xl border-2 border-dashed border-cozy-peach/55 bg-cozy-paper/75 flex flex-col items-center justify-center p-2 text-center gap-1">
                          <MousePointerClick className="w-4 h-4 text-cozy-peach" />
                          <span className="font-semibold text-[11px]">
                            左侧 35%
                          </span>
                          <span className="text-[10px] text-cozy-latte">
                            桌面图标保护区，空白处自动点穿
                          </span>
                        </div>
                        <div className="col-span-8 rounded-xl border border-cozy-border bg-cozy-paper p-2 flex flex-col gap-1.5 shadow-journal-sm">
                          <div className="h-3 rounded-full bg-cozy-sakura/70 w-full flex items-center px-2 text-[9px] text-cozy-cocoa font-medium">
                            顶部控制栏
                          </div>
                          <div className="flex-1 grid grid-cols-2 gap-1.5">
                            <div className="rounded-lg bg-cozy-beige/70 border border-cozy-border/70 flex items-center justify-center text-[10px]">
                              月历
                            </div>
                            <div className="rounded-lg bg-cozy-beige/70 border border-cozy-border/70 flex items-center justify-center text-[10px]">
                              待办清单
                            </div>
                            <div className="rounded-lg bg-cozy-beige/70 border border-cozy-border/70 flex items-center justify-center text-[10px]">
                              计划进度
                            </div>
                            <div className="rounded-lg bg-cozy-mint border border-cozy-mint-border flex items-center justify-center text-[10px]">
                              便利贴备忘
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="mt-2 rounded-lg bg-cozy-sakura/40 border border-cozy-peach/35 px-2.5 py-1 text-[10px] text-cozy-cocoa flex items-center gap-1.5">
                        <Layers className="w-3 h-3 text-cozy-coral shrink-0" />
                        <span>
                          底层：独立壁纸窗口（静态/动态视频/粒子氛围）置于桌面图标下方
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border px-2.5 py-2 text-[11px]">
                        <div className="font-semibold text-cozy-cocoa mb-0.5">
                          Win + D 常驻可见
                        </div>
                        <p className="text-[10px] text-cozy-latte">
                          最小化所有窗口回到桌面时，手账卡片依然在原地陪伴您。
                        </p>
                      </div>
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border px-2.5 py-2 text-[11px]">
                        <div className="font-semibold text-cozy-cocoa mb-0.5">
                          不占任务栏空间
                        </div>
                        <p className="text-[10px] text-cozy-latte">
                          隐藏在任务栏与 Alt+Tab 中，平时通过右下角系统托盘管理。
                        </p>
                      </div>
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border px-2.5 py-2 text-[11px]">
                        <div className="font-semibold text-cozy-cocoa mb-0.5">
                          空白区智能点穿
                        </div>
                        <p className="text-[10px] text-cozy-latte">
                          锁定排版时，卡片以外的透明区域可直接双击桌面图标。
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {step === 1 && (
                  <>
                    <p>
                      上方高亮的就是<strong>顶部控制栏</strong>
                      ，所有全局快捷操作都在这里：
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-2.5 flex items-start gap-2">
                        <BookOpen className="w-4 h-4 text-cozy-sky shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">使用教程</div>
                          <div className="text-[11px] text-cozy-latte">
                            随时重新打开本指南或查阅常见问题。
                          </div>
                        </div>
                      </div>
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-2.5 flex items-start gap-2">
                        <Palette className="w-4 h-4 text-cozy-peach shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">壁纸与设置</div>
                          <div className="text-[11px] text-cozy-latte">
                            切换预设/内置/自定义壁纸、开启隐藏小组件、自启与备份。
                          </div>
                        </div>
                      </div>
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-2.5 flex items-start gap-2">
                        <Unlock className="w-4 h-4 text-cozy-cocoa shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">解锁排版</div>
                          <div className="text-[11px] text-cozy-latte">
                            进入自由拖拽、缩放、调透明度与显隐的编辑模式。
                          </div>
                        </div>
                      </div>
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-2.5 flex items-start gap-2">
                        <EyeOff className="w-4 h-4 text-cozy-coral shrink-0 mt-0.5" />
                        <div>
                          <div className="font-semibold">开穿透 / 重新贴底</div>
                          <div className="text-[11px] text-cozy-latte">
                            手动完全点穿桌面；最右侧叠层图标用于异常时恢复置底。
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl bg-cozy-coral/12 border border-cozy-coral/45 p-3 flex items-start gap-2">
                      <HelpCircle className="w-4 h-4 text-cozy-coral shrink-0 mt-0.5" />
                      <div className="text-[11px] leading-relaxed">
                        <strong className="text-cozy-coral">
                          重要提示：开启穿透后，桌面所有选项都将无法选中！
                        </strong>
                        <p className="mt-0.5 text-cozy-cocoa">
                          开启「开穿透」后，桌面上的按钮与卡片均无法点击或修改。如需恢复操作，请前往{" "}
                          <strong>
                            Windows 屏幕右下角任务栏状态栏（系统托盘，若折叠请先点「^」箭头）→
                            找到 CozyDesk 图标 → 鼠标右键 → 选择「关闭穿透模式」
                          </strong>{" "}
                          才可继续修改。
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {step === 2 && (
                  <>
                    <p>
                      切换下方标签，高亮框会同步指向桌面上对应的真实手账卡片：
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {CORE_DEMO_TABS.map((tab) => {
                        const Icon = tab.icon;
                        const active = demoTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setDemoTab(tab.id)}
                            className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                              active
                                ? "bg-cozy-peach text-cozy-paper border-cozy-peach shadow-journal-sm"
                                : "bg-cozy-beige/55 border-cozy-border text-cozy-cocoa hover:bg-cozy-sakura/45"
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>

                    {demoTab === "calendar" && (
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-2.5">
                        <p className="text-[11px]">
                          <strong>月历打卡：</strong>
                          显示农历、二十四节气（晴空蓝）与法定「休/班」角标。单击任意日期即可盖上可爱印章并写一句简短备忘。
                        </p>
                        <div className="text-[10px] text-cozy-latte font-medium">
                          试试点击挑选一个演示贴纸印章：
                        </div>
                        <div className="grid grid-cols-5 gap-1.5">
                          {CALENDAR_STAMPS.map((item) => {
                            const selected = demoStamp === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => setDemoStamp(item.id)}
                                className={`flex flex-col items-center gap-0.5 py-1.5 rounded-xl border transition-all ${
                                  selected
                                    ? "bg-cozy-sakura/65 border-cozy-peach shadow-journal-sm scale-105"
                                    : "bg-cozy-paper border-cozy-border/75 hover:bg-cozy-sakura/30"
                                }`}
                              >
                                <CalendarStampSvg
                                  stamp={item.id}
                                  className="w-5 h-5"
                                />
                                <span className="text-[10px]">
                                  {item.label}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {demoTab === "todo" && (
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-2">
                        <p className="text-[11px]">
                          <strong>待办清单：</strong>
                          右上角可切换「今日 /
                          长期」，输入框支持回车快捷添加。已完成项会划上删除线并自动沉底。
                        </p>
                        <button
                          type="button"
                          onClick={() => setDemoTodoDone((v) => !v)}
                          className="w-full rounded-xl bg-cozy-paper border border-cozy-border px-3 py-2 flex items-center gap-2 text-left hover:border-cozy-peach transition-colors"
                        >
                          <span
                            className={`w-[18px] h-[18px] rounded-[6px] border-[1.5px] flex items-center justify-center shrink-0 transition-all ${
                              demoTodoDone
                                ? "bg-cozy-peach border-cozy-peach text-cozy-paper"
                                : "bg-cozy-paper border-cozy-border"
                            }`}
                          >
                            {demoTodoDone && (
                              <Check className="w-3 h-3" strokeWidth={3} />
                            )}
                          </span>
                          <span
                            className={`text-xs ${
                              demoTodoDone
                                ? "line-through text-cozy-latte"
                                : "text-cozy-cocoa font-medium"
                            }`}
                          >
                            点我试试勾选完成效果（{demoTodoDone ? "已完成沉底" : "待办中"}）
                          </span>
                        </button>
                      </div>
                    )}

                    {demoTab === "progress" && (
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-2.5">
                        <p className="text-[11px]">
                          <strong>计划进度：</strong>
                          点击每颗星星的<strong>左半边</strong>设为半星、
                          <strong>右半边</strong>设为整星。鼠标悬停计划行可编辑或删除，顶部汇总栏自动计算总进度。
                        </p>
                        <DemoStarRating />
                      </div>
                    )}

                    {demoTab === "memo" && (
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-2.5">
                        <p className="text-[11px]">
                          <strong>便利贴备忘：</strong>
                          单击标题或正文即可直接编辑，失焦或 500ms
                          后自动保存到本地。有 2
                          张以上便签时，可点击卡片右上角切换「并排」对比视图。
                        </p>
                        <div
                          className={`rounded-xl border-[1.5px] px-3 py-2 transition-colors ${activeMemoStyle.bgClass} ${activeMemoStyle.borderClass}`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[11px] font-semibold">
                              演示信纸底色：{activeMemoStyle.label}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {DEMO_MEMO_THEMES.map((t) => (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => setDemoMemoTheme(t.id)}
                                  className={`px-2 py-0.5 rounded-full text-[10px] border transition-colors ${
                                    demoMemoTheme === t.id
                                      ? "bg-cozy-peach text-cozy-paper border-cozy-peach"
                                      : "bg-cozy-paper/80 border-cozy-border text-cozy-latte hover:text-cozy-cocoa"
                                  }`}
                                >
                                  {t.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <p className="text-[10px] text-cozy-latte">
                            “慢慢来，比较快。把今天的灵感记下来吧。”
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {step === 3 && (
                  <>
                    <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 flex items-start gap-2.5">
                      <MessageSquareQuote className="w-4 h-4 text-cozy-peach shrink-0 mt-0.5" />
                      <div className="space-y-1 text-[11px]">
                        <div className="font-semibold text-cozy-cocoa">
                          每日治愈语录（当前高亮）
                        </div>
                        <p className="text-cozy-latte">
                          内置 24 条暖心短句每日轮换；
                          <strong>双击语录贴片</strong>
                          即可自定义句子、恢复默认或隐藏。若想重新显示，解锁排版或在设置里勾选即可。
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 flex items-start gap-2.5">
                      <Lock className="w-4 h-4 text-cozy-sky shrink-0 mt-0.5" />
                      <div className="space-y-1.5 text-[11px]">
                        <div className="font-semibold text-cozy-cocoa">
                          自由拖拽排版（16px 网格吸附）
                        </div>
                        <p className="text-cozy-latte">
                          进入解锁态后，拖动卡片顶栏可移动位置，拖动右下角可缩放大小，还能单独调整每张卡片的背景透明度（0%–100%，仅背景透明、文字常亮）、点击「字色」快捷调色、隐藏/恢复或一键重置默认排版。
                        </p>
                        <button
                          type="button"
                          onClick={handleUnlockLayoutNow}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-colors"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          立即体验解锁排版
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {step === 4 && (
                  <>
                    <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <ImagePlus className="w-4 h-4 text-cozy-peach" />
                        <span>4 种壁纸模式与全屏节能</span>
                      </div>
                      <ul className="space-y-1 text-[11px] text-cozy-latte list-disc pl-4">
                        <li>
                          <strong className="text-cozy-cocoa">预设主题</strong>
                          ：暖冬奶油粉 / 春日樱花米 / 晚安拿铁星夜。
                        </li>
                        <li>
                          <strong className="text-cozy-cocoa">内置壁纸库</strong>
                          ：自动扫描根目录 <code>data/</code>
                          ，悬停动态壁纸即可预览播放。
                        </li>
                        <li>
                          <strong className="text-cozy-cocoa">自定义媒体</strong>
                          ：支持导入本地 PNG/JPG/WebP 或 MP4/WebM 静音循环视频。
                        </li>
                        <li>
                          <strong className="text-cozy-cocoa">原生透明</strong>
                          ：保留 Windows 原本桌面壁纸，只叠加手账卡片与轻量粒子。
                        </li>
                        <li>
                          默认开启「全屏应用自动休眠」，打游戏或看全屏视频时自动暂停动态壁纸与粒子。
                        </li>
                      </ul>
                    </div>

                    <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-1.5 text-[11px]">
                      <div className="font-semibold text-cozy-cocoa flex items-center gap-1.5">
                        <Palette className="w-3.5 h-3.5 text-cozy-coral" />
                        <span>自定义字体颜色与月历高亮</span>
                      </div>
                      <p className="text-cozy-latte leading-relaxed">
                        壁纸色调与字色相近时，可前往「壁纸与设置 → 字体与配色」一键切换 6 套场景配色、开启浅/深底柔光描边、按模块独立调色，并自定义节假日、周末、节气与「今日」高亮色。
                      </p>
                      <button
                        type="button"
                        onClick={handleOpenTypographyNow}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-colors"
                      >
                        <Sparkles className="w-3 h-3" />
                        前往字体与配色
                      </button>
                    </div>

                    <div className="rounded-xl bg-cozy-sakura/30 border border-dashed border-cozy-peach/65 p-3 space-y-2">
                      <div className="text-[11px] font-semibold text-cozy-cocoa">
                        隐藏的 2 个治愈拓展小组件（按需一键开启）：
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="rounded-xl bg-cozy-paper border border-cozy-border p-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Coffee className="w-4 h-4 text-cozy-peach shrink-0" />
                            <div className="min-w-0">
                              <div className="font-semibold truncate">
                                热可可番茄钟
                              </div>
                              <div className="text-[10px] text-cozy-latte truncate">
                                热气动画 + 到点柔和通知
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleEnableWidget("pomodoro", "热可可番茄钟")
                            }
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold border shrink-0 transition-colors ${
                              effectiveLayouts.pomodoro.visible
                                ? "bg-cozy-mint border-cozy-mint-border text-cozy-cocoa"
                                : "bg-cozy-peach text-cozy-paper border-cozy-peach hover:bg-cozy-coral"
                            }`}
                          >
                            {effectiveLayouts.pomodoro.visible
                              ? "已开启 ✓"
                              : "开启"}
                          </button>
                        </div>

                        <div className="rounded-xl bg-cozy-paper border border-cozy-border p-2.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CalendarHeart className="w-4 h-4 text-cozy-coral shrink-0" />
                            <div className="min-w-0">
                              <div className="font-semibold truncate">
                                重要倒数日
                              </div>
                              <div className="text-[10px] text-cozy-latte truncate">
                                撕页手账风 + 自动算天
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleEnableWidget("countdown", "重要倒数日")
                            }
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold border shrink-0 transition-colors ${
                              effectiveLayouts.countdown.visible
                                ? "bg-cozy-mint border-cozy-mint-border text-cozy-cocoa"
                                : "bg-cozy-peach text-cozy-paper border-cozy-peach hover:bg-cozy-coral"
                            }`}
                          >
                            {effectiveLayouts.countdown.visible
                              ? "已开启 ✓"
                              : "开启"}
                          </button>
                        </div>
                      </div>

                      <div className="pt-1 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleOpenSettingsNow}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cozy-paper hover:bg-cozy-sakura/55 border border-cozy-border text-[11px] font-semibold text-cozy-cocoa transition-colors"
                        >
                          <Palette className="w-3.5 h-3.5 text-cozy-peach" />
                          打开壁纸与设置
                        </button>
                      </div>
                    </div>
                  </>
                )}

                {step === 5 && (
                  <>
                    <p className="text-[13px]">
                      准备就绪！最后记住这四个小贴士，用起来更安心：
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-1">
                        <div className="font-semibold flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-cozy-peach" />
                          系统托盘
                        </div>
                        <p className="text-[11px] text-cozy-latte">
                          开启穿透后若无法选中桌面选项，请右键状态栏右下角 CozyDesk 图标选择「关闭穿透模式」；也可由此检查更新、解锁排版或退出应用。
                        </p>
                      </div>
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-1">
                        <div className="font-semibold flex items-center gap-1.5">
                          <CloudDownload className="w-3.5 h-3.5 text-cozy-coral" />
                          在线更新（GitHub）
                        </div>
                        <p className="text-[11px] text-cozy-latte">
                          前往「壁纸与设置 → 组件与系统」可一键检查与下载 GitHub Releases 新版本（含 SHA-256 校验与可选镜像），升级不丢手账数据。
                        </p>
                      </div>
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-1">
                        <div className="font-semibold flex items-center gap-1.5">
                          <Power className="w-3.5 h-3.5 text-cozy-sage" />
                          开机自动启动
                        </div>
                        <p className="text-[11px] text-cozy-latte">
                          可在「壁纸与设置 → 组件与系统」中一键开启或关闭登录自启。
                        </p>
                      </div>
                      <div className="rounded-xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-1">
                        <div className="font-semibold flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-cozy-sky" />
                          自动保存与备份
                        </div>
                        <p className="text-[11px] text-cozy-latte">
                          数据自动写入{" "}
                          <code className="px-1 rounded bg-cozy-paper border border-cozy-border/70">
                            store.json
                          </code>
                          ，支持一键导出/导入 JSON 备份。
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl bg-cozy-mint border border-cozy-mint-border px-3 py-2.5 text-[11px] text-cozy-cocoa">
                      <strong>随时重看本教程：</strong>
                      ① 顶部栏点击「使用教程」 ② 「壁纸与设置 → 使用教程」 ③ 右键系统托盘选择「使用教程与功能介绍」。
                    </div>
                  </>
                )}
              </div>

              {/* Footer navigation */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-cozy-border/80">
                <button
                  type="button"
                  onClick={onClose}
                  className="text-[11px] text-cozy-latte hover:text-cozy-cocoa underline-offset-2 hover:underline"
                >
                  跳过教程
                </button>

                <div className="flex items-center gap-2">
                  {step > 0 && (
                    <button
                      type="button"
                      onClick={() => setStep((s) => Math.max(0, s - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border text-[11px] font-medium text-cozy-cocoa transition-colors"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      上一步
                    </button>
                  )}

                  {step < TOTAL_STEPS - 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setStep((s) => Math.min(TOTAL_STEPS - 1, s + 1))
                      }
                      className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-colors"
                    >
                      下一步
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onClose}
                      className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      开始使用 CozyDesk
                    </button>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="space-y-4 text-xs text-cozy-cocoa">
              {/* Feature Cheat Sheet */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {REFERENCE_GROUPS.map((group) => {
                  const Icon = group.icon;
                  return (
                    <section
                      key={group.title}
                      className="rounded-2xl bg-cozy-beige/45 border border-cozy-border p-3 space-y-2"
                    >
                      <h3 className="font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
                        <Icon className="w-3.5 h-3.5 text-cozy-peach" />
                        {group.title}
                      </h3>
                      <ul className="space-y-1.5">
                        {group.items.map((item) => (
                          <li key={item.name} className="text-[11px]">
                            <div className="font-medium text-cozy-cocoa">
                              {item.name}
                            </div>
                            <div className="text-[10px] text-cozy-latte leading-snug">
                              {item.desc}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </div>

              {/* FAQ */}
              <section className="space-y-2 border-t border-cozy-border/70 pt-3">
                <h3 className="font-semibold text-cozy-cocoa inline-flex items-center gap-1.5">
                  <HelpCircle className="w-3.5 h-3.5 text-cozy-sky" />
                  常见问题（FAQ）
                </h3>
                <div className="space-y-2">
                  {FAQ_LIST.map((faq) => (
                    <div
                      key={faq.q}
                      className="rounded-xl bg-cozy-paper border border-cozy-border/85 px-3 py-2 space-y-0.5"
                    >
                      <div className="text-[11px] font-semibold text-cozy-cocoa">
                        Q：{faq.q}
                      </div>
                      <p className="text-[10px] text-cozy-latte leading-relaxed">
                        A：{faq.a}
                      </p>
                    </div>
                  ))}
                </div>
              </section>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-cozy-border/80">
                <button
                  type="button"
                  onClick={() => setActiveTab("tour")}
                  className="px-3 py-1.5 rounded-xl bg-cozy-beige hover:bg-cozy-sakura/60 border border-cozy-border text-[11px] font-medium text-cozy-cocoa"
                >
                  回到分步演示
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3.5 py-1.5 rounded-xl bg-cozy-peach hover:bg-cozy-coral text-cozy-paper text-[11px] font-semibold shadow-journal-sm"
                >
                  我知道了
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export function OnboardingGuideModal() {
  const guideOpen = useDesktopStore((state) => state.guideOpen);
  const setGuideOpen = useDesktopStore((state) => state.setGuideOpen);
  const setOnboardingCompleted = useJournalStore(
    (state) => state.setOnboardingCompleted,
  );

  const handleClose = useCallback(() => {
    setOnboardingCompleted(true);
    setGuideOpen(false);
  }, [setOnboardingCompleted, setGuideOpen]);

  if (!guideOpen) return null;
  return <OnboardingGuideContent onClose={handleClose} />;
}
