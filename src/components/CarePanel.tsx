import { useEffect, useState } from "react";
import { Droplets, Eye, PersonStanding } from "lucide-react";
import { CARE, CARE_TYPES } from "../lib/care";
import { useDesktopStore } from "../stores/desktopStore";
import { useJournalStore } from "../stores/journalStore";

const icons = { water: Droplets, eyes: Eye, stretch: PersonStanding };
const input = "rounded-lg bg-cozy-paper px-2 py-1 border border-cozy-border text-xs text-cozy-cocoa";

export function CarePanel() {
  const status = useDesktopStore((s) => s.careStatus);
  const settings = useJournalStore((s) => s.careReminders);
  const update = useJournalStore((s) => s.updateCare);
  const { intervals, start, end, weekdays, pausedUntil } = settings;
  const [, refresh] = useState(0);
  useEffect(() => {
    if (pausedUntil <= Date.now()) return;
    const timer = window.setTimeout(() => refresh(Date.now()), pausedUntil - Date.now() + 1);
    return () => window.clearTimeout(timer);
  }, [pausedUntil]);
  const paused = pausedUntil > Date.now();
  const enabled = CARE_TYPES.some((type) => intervals[type]);
  return (
    <section className="space-y-3 text-xs text-cozy-cocoa">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">给自己留一点休息时间</h3>
        <button type="button" disabled={!enabled && !paused} className={input + " disabled:opacity-50 hover:bg-cozy-beige"}
          onClick={() => update({ pausedUntil: paused ? 0 : Date.now() + 3600000 })}>
          {paused ? "恢复提醒" : "暂停 1 小时"}
        </button>
      </div>
      {enabled && !paused && status && <p role="status" className="text-cozy-latte">{status}</p>}
      {paused && <p role="status">已暂停至 {new Date(pausedUntil).toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"})}，恢复后重新计时。</p>}
      {CARE_TYPES.map((type) => {
        const Icon = icons[type];
        const care = CARE[type];
        const minutes = intervals[type];
        const change = (value: number) => update({ intervals: { ...intervals, [type]: value } });
        return (
          <div key={type} className="flex items-center gap-3 rounded-xl border border-cozy-border p-3">
            <Icon size={19} className="text-cozy-latte shrink-0"/>
            <div className="flex-1">
              <label className="flex items-center gap-2 font-semibold">
                <input type="checkbox" checked={minutes > 0}
                  onChange={(e) => change(e.target.checked ? care.minutes : 0)} />
                {care.name}
              </label>
              <p className="mt-1 text-[11px] text-cozy-latte">{care.tip}</p>
            </div>
            <select aria-label={care.name + "间隔"} disabled={!minutes} className={input + " disabled:opacity-50"}
              value={minutes || care.minutes} onChange={(e) => change(Number(e.target.value))}>
              {[...new Set([5,10,15,20,30,45,60,90,120,180,minutes || care.minutes])].sort((a,b) => a-b)
                .map((n) => <option key={n} value={n}>每 {n} 分钟</option>)}
            </select>
          </div>
        );
      })}
      <div className="flex items-center flex-wrap gap-2">
        提醒时段
        <input type="time" aria-label="关爱开始时间" className={input} value={start}
          onChange={(e) => { if (e.target.value) update({ start: e.target.value }); }}/>
        至
        <input type="time" aria-label="关爱结束时间" className={input} value={end}
          onChange={(e) => { if (e.target.value) update({ end: e.target.value }); }}/>
        {start >= end && (start === end ? "全天" : "次日")}
        <label className="flex items-center gap-1 ml-auto">
          <input type="checkbox" checked={weekdays} onChange={(e) => update({weekdays: e.target.checked})}/>
          仅周一至周五
        </label>
      </div>
      <p className="text-[11px] text-cozy-latte leading-relaxed">
        按间隔提醒，不检测实际坐姿。应用需保持运行，修改设置或退出隐私、全屏模式后重新计时。时段内不足一个间隔时不会提醒。
      </p>
    </section>
  );
}
