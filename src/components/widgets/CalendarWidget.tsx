import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { HolidayUtil, Solar } from "lunar-javascript";
import { JournalCard } from "../JournalCard";
import { useLocalDay } from "../../lib/localDay";
import {
  CALENDAR_STAMPS,
  CalendarStampSvg,
  RibbonBowSticker,
} from "../HandDrawnStickers";
import { useDesktopStore } from "../../stores/desktopStore";
import {
  useJournalStore,
  type CalendarCheckIn,
  type StickerStampId,
} from "../../stores/journalStore";

const ENGLISH_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"] as const;

const MAX_CALENDAR_CACHE_ENTRIES = 24;
const calendarGridCache = new Map<string, CalendarDayCell[]>();

interface CalendarDayCell {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  isWeekend: boolean;
  lunarLabel: string;
  labelKind: "normal" | "jieqi" | "holiday" | "first";
  holidayTag: "休" | "班" | null;
  holidayName: string | null;
}

function toDateKey(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function buildCalendarGrid(year: number, month: number, today: Date): CalendarDayCell[] {
  const todayKey = toDateKey(
    today.getFullYear(),
    today.getMonth() + 1,
    today.getDate(),
  );

  const cacheKey = `${todayKey}:${year}-${month}`;
  const cached = calendarGridCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const firstDay = new Date(year, month - 1, 1);
  // Monday-first offset: Sun(0) -> 6, Mon(1) -> 0, ...
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i++) {
    const d = new Date(year, month - 1, 1 - startOffset + i);
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const key = toDateKey(y, m, day);
    const dow = d.getDay();
    const isWeekend = dow === 0 || dow === 6;

    const solar = Solar.fromYmd(y, m, day);
    const lunar = solar.getLunar();
    const holiday = HolidayUtil.getHoliday(y, m, day);
    const jieQi = lunar.getJieQi();
    const lunarFestivals = lunar.getFestivals();
    const solarFestivals = solar.getFestivals();
    const shortFestival =
      lunarFestivals.find((f) => f.length <= 4) ??
      solarFestivals.find((f) => f.length <= 4) ??
      null;

    let holidayTag: "休" | "班" | null = null;
    let holidayName: string | null = null;
    if (holiday) {
      holidayTag = holiday.isWork() ? "班" : "休";
      holidayName = holiday.getName();
    }

    let lunarLabel = lunar.getDayInChinese();
    let labelKind: CalendarDayCell["labelKind"] = "normal";

    if (shortFestival) {
      lunarLabel = shortFestival;
      labelKind = "holiday";
    } else if (jieQi) {
      lunarLabel = jieQi;
      labelKind = "jieqi";
    } else if (lunar.getDayInChinese() === "初一") {
      lunarLabel = `${lunar.getMonthInChinese()}月`;
      labelKind = "first";
    }

    cells.push({
      dateKey: key,
      year: y,
      month: m,
      day,
      inCurrentMonth: m === month,
      isToday: key === todayKey,
      isWeekend,
      lunarLabel,
      labelKind,
      holidayTag,
      holidayName,
    });
  }

  if (calendarGridCache.size >= MAX_CALENDAR_CACHE_ENTRIES) {
    const oldestKey = calendarGridCache.keys().next().value;
    if (oldestKey !== undefined) {
      calendarGridCache.delete(oldestKey);
    }
  }
  calendarGridCache.set(cacheKey, cells);
  return cells;
}

const CalendarCheckInPopover = memo(function CalendarCheckInPopover({
  cell,
  existing,
  onSave,
  onClear,
  onClose,
}: {
  cell: CalendarDayCell;
  existing?: CalendarCheckIn;
  onSave: (
    dateKey: string,
    payload: { stamp?: StickerStampId; note: string },
  ) => void;
  onClear: (dateKey: string) => void;
  onClose: () => void;
}) {
  const [draftStamp, setDraftStamp] = useState<StickerStampId | undefined>(
    existing?.stamp,
  );
  const [draftNote, setDraftNote] = useState(existing?.note ?? "");

  useEffect(() => {
    setDraftStamp(existing?.stamp);
    setDraftNote(existing?.note ?? "");
  }, [cell.dateKey, existing?.stamp, existing?.note]);

  const handleSave = () => {
    onSave(cell.dateKey, {
      stamp: draftStamp,
      note: draftNote,
    });
  };

  return (
    <div
      className="cozy-opaque-popover cozy-fade-in absolute inset-0 z-30 flex items-center justify-center p-3 bg-cozy-paper/65 backdrop-blur-[2px] rounded-b-[16px]"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="cozy-pop-enter w-full max-w-[300px] rounded-[18px] bg-cozy-paper border-[1.5px] border-cozy-peach/65 shadow-journal p-3.5 flex flex-col gap-3"
      >
        <div className="flex items-center justify-between">
          <div>
            <div className="font-display text-sm font-semibold text-cozy-cocoa">
              {cell.year}年{cell.month}月{cell.day}日
            </div>
            <div className="text-[11px] text-cozy-latte flex items-center gap-1.5">
              <span>{cell.lunarLabel}</span>
              {cell.holidayName && (
                <span className="text-cozy-coral">· {cell.holidayName}</span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭打卡弹窗"
            className="w-6 h-6 rounded-full hover:bg-cozy-beige flex items-center justify-center text-cozy-latte"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Stamp Picker */}
        <div>
          <div className="text-[11px] font-medium text-cozy-latte mb-1.5">
            选择手账贴纸印章
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {CALENDAR_STAMPS.map((item) => {
              const active = draftStamp === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() =>
                    setDraftStamp((prev) =>
                      prev === item.id ? undefined : item.id,
                    )
                  }
                  className={`flex flex-col items-center gap-0.5 py-1.5 rounded-xl border transition-all ${
                    active
                      ? "bg-cozy-sakura/65 border-cozy-peach shadow-journal-sm scale-105"
                      : "bg-cozy-beige/55 border-cozy-border/75 hover:bg-cozy-sakura/30"
                  }`}
                >
                  <CalendarStampSvg stamp={item.id} className="w-5 h-5" />
                  <span className="text-[10px] text-cozy-cocoa">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Short Note */}
        <div>
          <label className="text-[11px] font-medium text-cozy-latte block mb-1">
            简短日程备忘
          </label>
          <input
            type="text"
            maxLength={40}
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") handleSave();
            }}
            placeholder="写一句话纪念这一天..."
            className="w-full rounded-xl bg-cozy-beige/50 border border-cozy-border px-2.5 py-1.5 text-xs text-cozy-cocoa placeholder:text-cozy-latte/80 focus:outline-none focus:border-cozy-peach select-text"
          />
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          {existing ? (
            <button
              type="button"
              onClick={() => onClear(cell.dateKey)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-cozy-coral bg-cozy-coral/10 hover:bg-cozy-coral/20 border border-cozy-coral/35 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              清除
            </button>
          ) : (
            <span className="text-[10px] text-cozy-latte">支持回车保存</span>
          )}

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-cozy-beige hover:bg-cozy-sakura/50 text-cozy-cocoa border border-cozy-border transition-colors"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-cozy-peach hover:bg-cozy-coral text-cozy-paper border border-cozy-peach shadow-journal-sm transition-colors"
            >
              贴上打卡
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

export const CalendarWidget = memo(function CalendarWidget() {
  const layoutLocked = useDesktopStore((state) => state.layoutLocked);
  const recordInteraction = useDesktopStore((state) => state.recordInteraction);
  const calendarCheckIns = useJournalStore((state) => state.calendarCheckIns);
  const upsertCalendarCheckIn = useJournalStore(
    (state) => state.upsertCalendarCheckIn,
  );
  const clearCalendarCheckIn = useJournalStore(
    (state) => state.clearCalendarCheckIn,
  );

  const today = useLocalDay();
  const [browsing, setBrowsing] = useState<Date | null>(null);
  const viewYear = (browsing ?? today).getFullYear();
  const viewMonth = (browsing ?? today).getMonth() + 1;
  const [selectedCell, setSelectedCell] = useState<CalendarDayCell | null>(null);

  const cells = useMemo(
    () => buildCalendarGrid(viewYear, viewMonth, today),
    [viewYear, viewMonth, today],
  );
  const rowCount = cells.length === 42 ? 6 : 5;

  const monthCheckInCount = useMemo(() => {
    const prefix = `${viewYear}-${String(viewMonth).padStart(2, "0")}-`;
    let count = 0;
    for (const key of Object.keys(calendarCheckIns)) {
      if (key.startsWith(prefix)) count += 1;
    }
    return count;
  }, [calendarCheckIns, viewYear, viewMonth]);

  useEffect(() => {
    if (!selectedCell) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedCell(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedCell]);

  const changeMonth = (step: -1 | 1) => {
    const next = new Date(viewYear, viewMonth - 1 + step, 1);
    const current = next.getFullYear() === today.getFullYear() &&
      next.getMonth() === today.getMonth();
    setBrowsing(current ? null : next);
    setSelectedCell(null);
    recordInteraction(step === 1 ? "月历：切换至下一月" : "月历：切换至上一月");
  };

  const handleGoToday = () => {
    setBrowsing(null);
    setSelectedCell(null);
    recordInteraction("月历：回到今天");
  };

  const openCheckIn = (cell: CalendarDayCell) => {
    setSelectedCell(cell);
    recordInteraction(`月历：打开 ${cell.dateKey} 打卡`);
  };

  const handleSaveCheckIn = useCallback(
    (dateKey: string, payload: { stamp?: StickerStampId; note: string }) => {
      upsertCalendarCheckIn(dateKey, payload);
      recordInteraction(`月历：保存 ${dateKey} 打卡`);
      setSelectedCell(null);
    },
    [upsertCalendarCheckIn, recordInteraction],
  );

  const handleClearCheckIn = useCallback(
    (dateKey: string) => {
      clearCalendarCheckIn(dateKey);
      recordInteraction(`月历：清空 ${dateKey} 打卡`);
      setSelectedCell(null);
    },
    [clearCalendarCheckIn, recordInteraction],
  );

  const handleClosePopover = useCallback(() => {
    setSelectedCell(null);
  }, []);

  return (
    <JournalCard
      title="月历"
      icon={CalendarDays}
      accent="peach"
      layoutLocked={layoutLocked}
      delay={0.03}
      cornerSticker={<RibbonBowSticker className="w-11 h-9 rotate-[8deg]" />}
      bodyClassName="p-3 relative overflow-hidden"
      headerRight={
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => changeMonth(-1)}
            aria-label="上一月"
            className="w-6 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/70 border border-cozy-border flex items-center justify-center text-cozy-cocoa transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => changeMonth(1)}
            aria-label="下一月"
            className="w-6 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/70 border border-cozy-border flex items-center justify-center text-cozy-cocoa transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleGoToday}
            className="inline-flex items-center gap-1 px-2 py-0.5 h-6 rounded-lg bg-cozy-paper hover:bg-cozy-sakura/70 border border-cozy-border text-[11px] font-medium text-cozy-cocoa transition-colors"
          >
            <RotateCcw className="w-3 h-3 text-cozy-peach" />
            回到今天
          </button>
        </div>
      }
    >
      {/* Top Month Banner */}
      <div className="flex items-baseline justify-between px-1 pb-2 shrink-0">
        <div className="flex items-baseline gap-2">
          <span
            className="font-display text-3xl font-semibold leading-none"
            style={{ color: "var(--cozy-mod-accent, var(--cozy-peach))" }}
          >
            {viewMonth}月
          </span>
          <span className="font-display text-sm font-medium text-cozy-latte tracking-wide">
            {ENGLISH_MONTHS[viewMonth - 1]}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {monthCheckInCount > 0 && (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cozy-sakura/70 border border-cozy-border text-[10px] font-medium text-cozy-cocoa"
              title={`本月已打卡 ${monthCheckInCount} 天`}
            >
              本月打卡 {monthCheckInCount} 天
            </span>
          )}
          <span className="font-display text-sm font-semibold text-cozy-cocoa/80 bg-cozy-beige px-2.5 py-0.5 rounded-full border border-cozy-border">
            {viewYear}
          </span>
        </div>
      </div>

      {/* Weekday Header Strip */}
      <div className="grid grid-cols-7 gap-1 mb-1.5 px-0.5 py-1 rounded-xl bg-cozy-sakura/80 border border-cozy-border/80 text-center text-[11px] font-semibold shrink-0">
        {WEEKDAYS.map((wd, idx) => (
          <span
            key={wd}
            className={idx >= 5 ? "" : "text-cozy-cocoa"}
            style={
              idx >= 5
                ? { color: "var(--cozy-cal-weekend, var(--cozy-coral))" }
                : undefined
            }
          >
            {wd}
          </span>
        ))}
      </div>

      {/* 7x5 / 7x6 Date Grid */}
      <div
        className={`flex-1 min-h-0 grid grid-cols-7 gap-1 ${
          rowCount === 6 ? "grid-rows-6" : "grid-rows-5"
        }`}
      >
        {cells.map((cell) => {
          const checkIn = calendarCheckIns[cell.dateKey];
          const isRestDay = cell.holidayTag === "休";
          const isMakeupWorkday = cell.holidayTag === "班";
          const isHolidayDate = isRestDay || cell.labelKind === "holiday";
          const isRegularWeekend =
            cell.isWeekend && !isMakeupWorkday && !isHolidayDate;

          const dayColorStyle = cell.isToday
            ? { color: "var(--cozy-cal-today-text, var(--cozy-coral))" }
            : isHolidayDate
              ? { color: "var(--cozy-cal-holiday, var(--cozy-coral))" }
              : isRegularWeekend
                ? { color: "var(--cozy-cal-weekend, var(--cozy-coral))" }
                : undefined;

          const subColorClass =
            cell.labelKind === "jieqi"
              ? "font-semibold"
              : cell.labelKind === "holiday"
                ? "font-medium"
                : cell.labelKind === "first"
                  ? "font-medium"
                  : "text-cozy-latte";

          const subColorStyle =
            cell.labelKind === "jieqi"
              ? { color: "var(--cozy-cal-solar, var(--cozy-sky))" }
              : cell.labelKind === "holiday"
                ? { color: "var(--cozy-cal-holiday, var(--cozy-coral))" }
                : cell.labelKind === "first"
                  ? { color: "var(--cozy-mod-accent, var(--cozy-peach))" }
                  : undefined;

          const isSelected = selectedCell?.dateKey === cell.dateKey;

          return (
            <button
              key={cell.dateKey}
              aria-current={cell.isToday ? "date" : undefined}
              type="button"
              onClick={() => openCheckIn(cell)}
              title={[
                cell.dateKey,
                cell.holidayName ?? "",
                checkIn?.note ?? "",
              ]
                .filter(Boolean)
                .join(" · ")}
              className={`relative rounded-xl px-1 py-0.5 flex flex-col items-center justify-center transition-all border ${
                cell.isToday
                  ? "bg-cozy-sakura/55 shadow-journal-sm"
                  : isSelected
                    ? "bg-cozy-beige border-cozy-star-stroke/70"
                    : "bg-cozy-paper/75 hover:bg-cozy-beige/85 border-transparent hover:border-cozy-border"
              } ${!cell.inCurrentMonth ? "opacity-60" : ""}`}
              style={
                cell.isToday
                  ? {
                      borderColor:
                        "var(--cozy-cal-today-ring, var(--cozy-peach))",
                      boxShadow:
                        "0 0 0 2px var(--cozy-cal-today-ring, var(--cozy-peach))",
                    }
                  : undefined
              }
            >
              {/* Holiday Rest / Workday tiny corner tag */}
              {cell.holidayTag && (
                <span
                  className="absolute top-0.5 left-1 text-[9px] font-bold leading-none"
                  style={{
                    color: isRestDay
                      ? "var(--cozy-cal-holiday, var(--cozy-coral))"
                      : "var(--cozy-cal-workday, var(--cozy-latte))",
                  }}
                >
                  {cell.holidayTag}
                </span>
              )}

              {/* Check-in stamp sticker badge */}
              {checkIn?.stamp ? (
                <span className="absolute top-0.5 right-0.5 drop-shadow-[0_1px_2px_rgba(138,102,82,0.18)]">
                  <CalendarStampSvg
                    stamp={checkIn.stamp}
                    className="w-3.5 h-3.5"
                  />
                </span>
              ) : checkIn?.note ? (
                <span
                  className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: "var(--cozy-mod-accent, var(--cozy-peach))",
                  }}
                />
              ) : null}

              <span
                className={`font-display text-sm leading-tight font-semibold ${
                  dayColorStyle ? "" : "text-cozy-cocoa"
                }`}
                style={dayColorStyle}
              >
                {cell.day}
              </span>
              <span
                className={`text-[10px] leading-tight truncate max-w-full ${subColorClass}`}
                style={subColorStyle}
              >
                {cell.lunarLabel}
              </span>
            </button>
          );
        })}
      </div>

      {/* Lightweight Check-In Popover Overlay */}
      {selectedCell && (
        <CalendarCheckInPopover
          cell={selectedCell}
          existing={calendarCheckIns[selectedCell.dateKey]}
          onSave={handleSaveCheckIn}
          onClear={handleClearCheckIn}
          onClose={handleClosePopover}
        />
      )}
    </JournalCard>
  );
});
