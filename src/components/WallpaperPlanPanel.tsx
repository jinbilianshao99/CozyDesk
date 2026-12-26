import { memo, useMemo, useState } from "react";
import { useJournalStore } from "../stores/journalStore";
import { useDesktopStore } from "../stores/desktopStore";
import { wallpaperChoices, scheduledWallpaper } from "../lib/wallpaperPlan";
import { ROTATION_MINUTES, type WallpaperPlan } from "../lib/wallpaperTypes";

const field = "min-w-0 rounded-lg border border-cozy-border bg-cozy-paper px-2 py-1.5 text-cozy-cocoa";
const active = "bg-cozy-peach text-cozy-paper shadow-sm";

export function FavoriteToggle({ id, name }: { id: string; name: string }) {
  const plan = useJournalStore((s) => s.wallpaper.plan);
  const update = useJournalStore((s) => s.updateWallpaper);
  const on = plan.favorites.includes(id);
  return (
    <button type="button" aria-label={(on ? "取消收藏 " : "收藏 ") + name} aria-pressed={on}
      disabled={!on && plan.favorites.length >= 128}
      className={`rounded-lg text-[11px] py-1 px-2 truncate hover:bg-cozy-sakura/50 ${on ? "text-cozy-coral font-semibold" : "text-cozy-latte"}`}
      onClick={() => {
        const favorites = on ? plan.favorites.filter((key) => key !== id) : [...plan.favorites, id];
        update({ plan: { ...plan, favorites } });
      }}>
      {on ? "★" : "☆"} {name}
    </button>
  );
}

export const WallpaperPlanPanel = memo(function WallpaperPlanPanel() {
  const wp = useJournalStore((s) => s.wallpaper);
  const update = useJournalStore((s) => s.updateWallpaper);
  const library = useDesktopStore((s) => s.builtinWallpapers);
  const behind = useDesktopStore((s) => s.wallpaperBehindIcons);
  const light = useDesktopStore((s) => s.wallpaperLight);
  const [error, setError] = useState("");
  const { plan } = wp;
  const customLabel = wp.customPath ? wp.customFileName || "本地媒体" : null;
  const choices = useMemo(
    () => wallpaperChoices(library, customLabel),
    [library, customLabel],
  );
  const selected = useMemo(
    () => choices.filter((c) => plan.favorites.includes(c.id)),
    [choices, plan.favorites],
  );
  const patch = (change: Partial<WallpaperPlan>) => {
    const next = { ...plan, ...change };
    if (next.dayTime === next.nightTime || !next.dayTime || !next.nightTime) {
      setError("请为白天和夜晚选择不同的开始时间。");
      return;
    }
    setError("");
    update({ plan: next });
  };
  const current = scheduledWallpaper(plan, choices, new Date());

  return (
    <section className="rounded-2xl border border-cozy-border bg-cozy-paper/80 p-4 space-y-3 text-xs text-cozy-cocoa">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-sm">壁纸自动切换</h3>
        <div className="flex rounded-xl bg-cozy-beige p-1">
          {([["off", "手动"], ["rotate", "定时轮换"], ["dayNight", "昼夜切换"]] as const).map(([mode, label]) =>
            <button key={mode} type="button" aria-pressed={plan.mode === mode}
              className={`px-3 py-1 rounded-lg ${plan.mode === mode ? active : "hover:bg-cozy-sakura/50"}`}
              onClick={() => patch({ mode, startedAt: Date.now() })}>{label}</button>)}
        </div>
      </div>
      {plan.mode === "rotate" && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <label>轮换间隔 <select className={field} value={plan.interval} aria-label="轮换间隔"
              onChange={(e) => patch({ interval: Number(e.target.value), startedAt: Date.now() })}>
              {ROTATION_MINUTES.map((minutes) =>
                <option key={minutes} value={minutes}>{minutes < 60 ? minutes + " 分钟" : minutes / 60 + " 小时"}</option>)}
            </select></label>
            <button type="button" className={field} onClick={() => {
              const step = plan.interval * 60000;
              const pool = selected.length >= 2 ? selected.length : 3;
              const next = (Math.floor((Date.now() - plan.startedAt) / step) + 1) % pool;
              patch({ startedAt: Date.now() - next * step });
            }}>下一张</button>
          </div>
          <p>{selected.length >= 2 ? "按收藏顺序轮换 " + selected.length + " 张壁纸" : "收藏不足两张，默认轮换三款预设。点星标可更改收藏。"}</p>
        </div>
      )}
      {plan.mode === "dayNight" && (["day", "night"] as const).map((period) => {
        const label = period === "day" ? "白天" : "夜晚";
        const timeKey = period === "day" ? "dayTime" : "nightTime";
        const idKey = period === "day" ? "dayId" : "nightId";
        return <div key={period} className="flex gap-2 items-center">
          <span>{label}</span>
          <input className={field} type="time" aria-label={label + "开始"} value={plan[timeKey]}
            onChange={(e) => patch({ [timeKey]: e.target.value })} />
          <select className={field + " flex-1"} aria-label={label + "壁纸"} value={plan[idKey]}
            onChange={(e) => patch({ [idKey]: e.target.value })}>
            {!choices.some(c => c.id === plan[idKey]) && <option value={plan[idKey]}>资源不可用，使用默认预设</option>}
            {choices.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>;
      })}
      {error && <p role="alert" className="text-cozy-coral">{error}</p>}
      {plan.mode !== "off" && <p className="text-cozy-latte leading-relaxed">
        当前为「{current.choice.name}」，下次切换时间 {new Date(current.next).toLocaleTimeString("zh-CN", {hour:"2-digit", minute:"2-digit", hour12:false})}。
        手选壁纸会停止自动切换。自动切换仅在应用内生效。
      </p>}
      <div className="flex flex-wrap gap-1 items-center">
        <span>预设与本地收藏</span>
        {choices.filter(c => !c.id.startsWith("builtin:")).map(c => <FavoriteToggle key={c.id} id={c.id} name={c.name} />)}
      </div>
      <div className="border-t border-cozy-border pt-3 space-y-2">
        <label className="flex gap-2 items-center">
          <input type="checkbox" checked={wp.autoInk} onChange={(e) => update({autoInk: e.target.checked})} />
          自动匹配文字颜色
        </label>
        <p className="text-[11px] text-cozy-latte">
          {wp.autoInk && light === null ? "未读取到亮度，沿用手动配色。" : "根据壁纸亮度和卡片透明度配色，保留单独设置的组件颜色。"}
        </p>
        <label className="flex gap-2 items-center">
          <input type="checkbox" checked={wp.spanMonitors} onChange={(e) => update({spanMonitors: e.target.checked})} />
          壁纸跨屏铺满
        </label>
        <p className="text-[11px] text-cozy-latte">
          {behind ? "通过 Windows 桌面宿主跨屏显示同一张壁纸，手账留在主屏。" : "当前使用单窗口模式。跨屏设置会在桌面底层模式可用时生效。"}
        </p>
      </div>
    </section>
  );
});
