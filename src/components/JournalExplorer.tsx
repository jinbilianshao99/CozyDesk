import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { BookOpen, CalendarDays, Check, ChevronLeft, ChevronRight, Copy, Search, X } from "lucide-react";
import { useJournalStore } from "../stores/journalStore";
import { useLocalDay } from "../lib/localDay";
import { addDaysToDate, formatLocalDateKey } from "../lib/smartTodoParser";
import {
  entriesOf, indexEntries, kindNames, overdue, rowKey, searchEntries, weeklyReport,
  weekOf, type Entry, type Scope, type Status,
} from "../lib/journalExplorer";

const pageSize = 40;
const button = "inline-flex items-center justify-center gap-1.5 rounded-xl border border-cozy-border bg-cozy-paper px-3 py-2 text-xs font-semibold hover:bg-cozy-sakura transition-colors disabled:opacity-40";
const active = "bg-cozy-cocoa text-cozy-paper";
const scopeNames = {all:"全部", ...kindNames};
const statusNames = {all:"全部状态",pending:"未完成",done:"已完成",overdue:"已逾期"};
const weekdays = ["一","二","三","四","五","六","日"];

function useEntries() {
  const todos = useJournalStore(s => s.todos);
  const memos = useJournalStore(s => s.memos);
  const plans = useJournalStore(s => s.plans);
  const countdowns = useJournalStore(s => s.countdowns);
  const calendarCheckIns = useJournalStore(s => s.calendarCheckIns);
  const scheduleItems = useJournalStore(s => s.scheduleItems);
  return useMemo(() => entriesOf({todos,memos,plans,countdowns,calendarCheckIns,scheduleItems}),
    [todos,memos,plans,countdowns,calendarCheckIns,scheduleItems]);
}

function dateLabel(row: Entry) {
  if (row.completed) return row.completed + " 完成";
  if (!row.date) return "";
  return [row.date, row.time, row.kind === "memo" ? "更新" : ""].filter(Boolean).join(" ");
}

function Excerpt({row, terms}: {row: Entry; terms: ReadonlyArray<string>}) {
  if (terms.length) {
    // Only inspect bodies for the current page. Titles and full notes remain unmodified.
    const fields = [row.body, ...(row.todo?.subtasks?.map((task) => task.text) ?? [])];
    for (const field of fields) {
      const text = field.normalize("NFKC");
      const lower = text.toLowerCase();
      const term = terms.find((word) => lower.includes(word));
      if (!term) continue;
      const i = lower.indexOf(term);
      return (
        <p className="text-xs truncate text-cozy-latte mt-0.5">
          {i > 8 && "…"}{text.slice(Math.max(0, i - 8),i)}
          <mark className="bg-cozy-star/70 px-0.5 rounded-sm text-cozy-cocoa">{text.slice(i,i+term.length)}</mark>
          {text.slice(i+term.length,i+term.length+80)}
        </p>
      );
    }
  }
  return row.body ? <p className="text-xs truncate text-cozy-latte mt-0.5">{row.body.slice(0,120)}</p> : null;
}

function Details({row, today, tomorrow, close}: {
  row: Entry; today: string; tomorrow: string; close: () => void;
}) {
  const state = useJournalStore.getState;
  const todo = row.todo;
  const activeTimer = useJournalStore((s) => {
    const { timer, focusMinutes, breakMinutes } = s.pomodoro;
    return !!timer && (!!timer.endsAt || timer.remainingMs < (timer.phase === "focus" ? focusMinutes : breakMinutes) * 60000);
  });
  const canMove = todo && !todo.done && (!todo.dueDate || todo.dueDate <= today);
  const showMemo = () => {
    const journal = state();
    journal.setActiveMemoId(row.id);
    if (!journal.layouts?.memo.visible) journal.updateWidgetLayout("memo", {visible:true});
    close();
  };
  return (
    <article tabIndex={-1} aria-label="记录详情" className="h-full overflow-y-auto p-4 sm:p-6 space-y-4 select-text break-words">
      <div className="text-xs text-cozy-latte flex flex-wrap gap-2 items-center">
        <span className="rounded-lg border border-cozy-border px-2 py-1 bg-cozy-beige">{kindNames[row.kind]}</span>
        {dateLabel(row)}
        {overdue(row,today) && <span className="text-[#A64A3D]">已逾期</span>}
      </div>
      <h3 className="text-lg font-semibold leading-snug">{row.title}</h3>
      {row.body && <p className="text-sm leading-7 whitespace-pre-wrap">{row.body}</p>}
      {todo && (
        <>
          {todo.dueDate && <p className="text-xs text-cozy-latte">截止于 {todo.dueDate} {todo.dueTime}
            {todo.reminderEnabled && (todo.remindAt || todo.dueTime) && " · 提醒 " + (todo.remindAt || todo.dueTime)}
          </p>}
          {!!todo.subtasks?.length && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold">子任务</h4>
              {todo.subtasks.map((sub) => (
                <label key={sub.id} className="flex items-start gap-2 text-sm cursor-pointer">
                  <input className="mt-1" type="checkbox" checked={sub.done}
                    onChange={() => state().toggleSubtask(todo.id,sub.id)} />
                  <span className={sub.done ? "line-through text-cozy-latte" : ""}>{sub.text}</span>
                </label>
              ))}
            </div>
          )}
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {row.kind === "memo" && <button className={button} onClick={showMemo}><BookOpen size={15}/>打开便签</button>}
        {todo && !todo.done && <button className={button} onClick={() => {
          const journal = state();
          if (!activeTimer) {
            const remainingMs = journal.pomodoro.focusMinutes * 60000;
            journal.updatePomodoro({timer: {
              todoId: todo.id, phase: "focus", remainingMs, endsAt: Date.now() + remainingMs,
            }});
          }
          journal.updateWidgetLayout("pomodoro", {visible:true});
          close();
        }}>{activeTimer ? "查看当前计时" : "开始专注"}</button>}
        {(todo || row.kind === "schedule") && (
          <button className={button} onClick={() => todo ? state().toggleTodo(todo.id) : state().toggleScheduleItem(row.id)}>
            <Check size={15}/>{row.done ? "恢复为未完成" : "标记完成"}
          </button>
        )}
        {canMove && todo.dueDate !== today && <button className={button}
          onClick={() => state().moveTodoToDay(todo.id,today)}>移到今天</button>}
        {canMove && <button className={button} onClick={() => state().moveTodoToDay(todo.id,tomorrow)}>移到明天</button>}
      </div>
    </article>
  );
}

function Report({text, back}: {text: string; back: () => void}) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [message, setMessage] = useState("");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("周报已复制");
    } catch {
      field.current?.focus();
      field.current?.select();
      setMessage("已选中全文，请按 Ctrl+C 复制");
    }
  };
  return (
    <section className="p-5 min-h-0 flex flex-1 flex-col gap-3">
      <p className="text-xs text-cozy-latte">只包含待办和日程。复制前请核对内容。</p>
      <textarea readOnly ref={field} aria-label="周报预览" value={text}
        className="flex-1 min-h-0 rounded-xl border border-cozy-border bg-cozy-paper p-4 leading-7 select-text resize-none" />
      <div className="flex flex-wrap gap-2 items-center justify-end">
        <span role="status" className="mr-auto text-xs">{message}</span>
        <button className={button} onClick={back}>返回周览</button>
        <button className={button} onClick={() => void copy()}><Copy size={14}/>复制周报</button>
      </div>
    </section>
  );
}

export default function JournalExplorer({onClose}: {onClose: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [mode,setMode] = useState<"search"|"week"|"report">("search");
  const [query,setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [scope,setScope] = useState<Scope>("all");
  const [status,setStatus] = useState<Status>("all");
  const [offset,setOffset] = useState(0);
  const [day,setDay] = useState<string | null>(null);
  const [selection,setSelection] = useState<string | null>(null);
  const [page,setPage] = useState(0);
  const today = useLocalDay();
  const todayKey = formatLocalDateKey(today);
  const rows = useEntries();
  const hasQuery = !!deferredQuery.trim() && mode === "search";
  const queryTerms = useMemo(
    () =>
      hasQuery
        ? deferredQuery.trim().normalize("NFKC").toLowerCase().split(/\s+/).filter(Boolean)
        : [],
    [deferredQuery, hasQuery],
  );
  const index = useMemo(() => indexEntries(rows, hasQuery), [rows,hasQuery]);
  const viewingWeek = mode !== "search";
  const week = useMemo(() => weekOf(viewingWeek ? rows : [],today,offset),[viewingWeek,rows,today,offset]);
  const matches = useMemo(() => mode === "search"
    ? searchEntries(index, deferredQuery, scope, status, todayKey)
    : week.days.find((d) => d.key === day)?.entries ?? week.ordered,
    [mode,index,deferredQuery,scope,status,todayKey,week,day]);
  const pageCount = Math.max(1, Math.ceil(matches.length/pageSize));
  const current = Math.min(page,pageCount-1);
  const start = current * pageSize;
  const visible = matches.slice(start,start+pageSize);
  const selected = visible.find((row) => rowKey(row) === selection) ?? visible[0];
  const selectedIndex = visible.indexOf(selected);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    input.current?.focus();
    return () => node.close();
  }, []);
  useEffect(() => {
    if (mode === "search") input.current?.focus();
  }, [mode]);
  useEffect(() => {
    setDay(null);
    setPage(0);
  }, [todayKey]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({block:"nearest"});
  }, [selectedIndex,current,mode,selection]);

  function reset(newPage = 0) {
    setSelection(null);
    setPage(newPage);
    if (list.current) list.current.scrollTop = 0;
  }
  function switchMode(next: "search"|"week") {
    setMode(next);
    reset();
    if (next === "search") input.current?.focus();
  }
  function navigate(e: KeyboardEvent) {
    if (!selected || e.nativeEvent.isComposing || e.altKey || e.ctrlKey) return;
    if (e.key === "Enter") {
      e.preventDefault();
      dialog.current?.querySelector<HTMLElement>("article")?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const next = start + selectedIndex + (e.key === "ArrowDown" ? 1 : -1);
    if (next < 0 || next >= matches.length) return;
    setPage(Math.floor(next/pageSize));
    setSelection(rowKey(matches[next]));
  }

  const undo = useJournalStore((s) => s.undo);
  const undoLabel = useJournalStore((s) => s.undoLabel);
  const dailyMinutes = useJournalStore((s) => s.pomodoro.dailyMinutes);
  const focusMinutes = week.days.reduce((sum, day) => sum + (dailyMinutes[day.key] ?? 0), 0);
  const weekStart = week.days[0].key;
  const weekEnd = week.days[6].key;
  const heading = mode === "search" ? "搜索手账" : mode === "week" ? "每周安排" : "周报预览";
  const clearFilters = () => {
    setQuery("");
    setScope("all");
    setStatus("all");
    reset();
    input.current?.focus();
  };

  return (
    <dialog ref={dialog} aria-label="搜索与周览" data-cozy-interactive="true"
      onCancel={onClose} onClick={(e) => { if (e.target === dialog.current) onClose(); }}
      className="fixed inset-0 m-auto w-[900px] max-w-[96vw] h-[640px] max-h-[92vh] rounded-3xl border-[1.5px] border-cozy-border bg-cozy-paper text-cozy-cocoa shadow-journal p-0 backdrop:bg-[#53372E]/30 backdrop:backdrop-blur-[2px]">
      <div className="flex h-full flex-col text-sm">
        <header className="flex items-center gap-2 sm:gap-4 border-b border-cozy-border bg-gradient-to-r from-cozy-sakura/40 via-cozy-paper to-cozy-beige/55 px-4 sm:px-6 py-3">
          <h2 className="hidden sm:block font-display text-base font-semibold tracking-wide">{heading}</h2>
          <div className="mr-auto flex p-1 rounded-xl bg-cozy-beige/85 border border-cozy-border/70 gap-1">
            <button aria-pressed={mode === "search"} onClick={() => switchMode("search")}
              className={"flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors " + (mode === "search" ? active : "hover:bg-cozy-paper/70")}>
              <Search size={14}/>搜索
            </button>
            <button aria-pressed={mode !== "search"} onClick={() => switchMode("week")}
              className={"flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors " + (mode !== "search" ? active : "hover:bg-cozy-paper/70")}>
              <CalendarDays size={14}/>周览
            </button>
          </div>
          {undoLabel && mode !== "report" &&
            <button title={undoLabel} onClick={undo} className={button}>撤销</button>}
          <button aria-label="关闭搜索与周览" onClick={onClose} className="p-2 rounded-full hover:bg-cozy-beige text-cozy-latte hover:text-cozy-cocoa transition-colors">
            <X size={18}/>
          </button>
        </header>
        {mode === "report" ? <Report text={weeklyReport(week, focusMinutes)} back={() => setMode("week")}/> : <>
          {mode === "search" ? (
            <div className="px-4 sm:px-6 py-3.5 space-y-2.5 bg-cozy-paper/70">
              <div className="flex items-center gap-2 rounded-xl bg-cozy-beige/45 border border-cozy-border px-3 focus-within:border-cozy-peach focus-within:bg-cozy-paper transition-colors">
                <Search size={17} className="text-cozy-latte" />
                <input ref={input} aria-label="搜索手账" role="combobox" aria-expanded={true} aria-controls="journal-results"
                  aria-activedescendant={selected ? "result-" + selectedIndex : undefined}
                  value={query} maxLength={160} autoComplete="off" onKeyDown={navigate}
                  onChange={(e) => { setQuery(e.target.value); reset(); }}
                  placeholder="输入关键词、#标签、子任务或日期，空格可组合搜索"
                  className="w-full min-w-0 py-2.5 bg-transparent select-text text-sm placeholder:text-cozy-latte/80 focus:outline-none" />
                {query && <button aria-label="清除关键词" className="p-1 rounded-full hover:bg-cozy-beige text-cozy-latte hover:text-cozy-cocoa transition-colors" onClick={() => {setQuery(""); reset(); input.current?.focus();}}><X size={15}/></button>}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(Object.keys(scopeNames) as Scope[]).map((value) => (
                  <button key={value} aria-pressed={scope === value}
                    onClick={() => {setScope(value); reset(); if (!["todo","schedule","all"].includes(value)) setStatus("all");}}
                    className={"rounded-xl px-3 py-1.5 text-xs transition-colors " + (scope === value ? "bg-cozy-sakura border border-cozy-peach/45 font-semibold" : "border border-transparent hover:bg-cozy-beige")}>
                    {scopeNames[value]}
                  </button>
                ))}
                {["todo","schedule","all"].includes(scope) && (
                  <select aria-label="完成状态" value={status} className="ml-auto rounded-lg border border-cozy-border bg-cozy-paper px-2 py-1.5 text-xs"
                    onChange={(e) => {setStatus(e.target.value as Status); reset();}}>
                    {(Object.keys(statusNames) as Status[]).map((value) =>
                      <option key={value} value={value}>{statusNames[value]}</option>)}
                  </select>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3 py-3 px-4 sm:px-6 bg-cozy-paper/70">
              <div className="flex items-center flex-wrap gap-2">
                <button aria-label="上一周" className="p-1.5 rounded-lg border border-cozy-border bg-cozy-paper hover:bg-cozy-beige transition-colors" onClick={() => {setOffset(offset-1); setDay(null); reset();}}><ChevronLeft size={15}/></button>
                <span className="font-display font-semibold text-xs px-1">{weekStart} 至 {weekEnd}</span>
                <button aria-label="下一周" className="p-1.5 rounded-lg border border-cozy-border bg-cozy-paper hover:bg-cozy-beige transition-colors" onClick={() => {setOffset(offset+1); setDay(null); reset();}}><ChevronRight size={15}/></button>
                <button className={button} onClick={() => {setOffset(0); setDay(null); reset();}}>本周</button>
                <button className={button + " ml-auto"} onClick={() => setMode("report")}><Copy size={14}/>预览周报</button>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {week.days.map((d,i) => (
                  <button key={d.key} aria-label={d.key} aria-pressed={day === d.key} aria-current={d.key === todayKey ? "date" : undefined}
                    className={"rounded-xl py-2 border text-xs transition-colors " + (day === d.key ? "bg-cozy-sakura border-cozy-peach shadow-journal-sm" :
                      d.key === todayKey ? "bg-cozy-paper border-cozy-peach/80" : "bg-cozy-beige/40 border-cozy-border hover:bg-cozy-beige")}
                    onClick={() => { setDay(day === d.key ? null : d.key); reset(); }}>
                    <span className="block">周{weekdays[i]} <b className="font-display">{d.key.slice(-2)}</b></span>
                    <span className="block mt-1 text-[11px] text-cozy-latte">{d.entries.length ? d.entries.length + " 项" + (d.completed ? " · 完成 " + d.completed : "") : "—"}</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-cozy-latte">
                <span className="px-2 py-0.5 rounded-full bg-cozy-beige/70 border border-cozy-border/70">专注 <b className="text-cozy-cocoa">{focusMinutes}</b> 分钟</span>
                <span className="px-2 py-0.5 rounded-full bg-cozy-mint border border-cozy-mint-border text-cozy-cocoa">全周完成待办 <b>{week.completed.length}</b></span>
                <span className="px-2 py-0.5 rounded-full bg-cozy-paper border border-cozy-border">待完成 <b className="text-cozy-cocoa">{week.pending.length}</b></span>
                <span className="px-2 py-0.5 rounded-full bg-cozy-paper border border-cozy-border">日程 <b className="text-cozy-cocoa">{week.schedules.length}</b></span>
                <span className="hidden md:inline text-[11px]">待办按完成日或截止日归入周览</span>
                {day && <button className="ml-auto underline hover:text-cozy-cocoa" onClick={() => {setDay(null); reset();}}>查看整周</button>}
              </div>
            </div>
          )}
          <div className="min-h-0 flex-1 border-y border-cozy-border grid grid-cols-[42%_58%]">
            <div id="journal-results" ref={list} role="listbox" tabIndex={0} aria-label="手账记录" onKeyDown={navigate}
              aria-activedescendant={selected ? "result-" + selectedIndex : undefined}
              className="overflow-y-auto min-h-0 bg-cozy-beige/45 border-r border-cozy-border p-2 space-y-1">
              {visible.map((row,i) => (
                <div key={rowKey(row)} id={"result-" + i} role="option" aria-selected={row === selected}
                  aria-label={kindNames[row.kind] + " " + row.title.slice(0,120)}
                  onClick={() => setSelection(rowKey(row))}
                  className={"cursor-pointer rounded-xl p-3 transition-colors " + (row === selected ? "bg-cozy-sakura-paper ring-1 ring-inset ring-cozy-peach shadow-journal-sm" : "hover:bg-cozy-paper/85")}>
                  <div className="flex flex-wrap gap-x-2 items-center text-[11px] text-cozy-latte">
                    <span className="px-1.5 py-0.5 rounded-md bg-cozy-paper/90 border border-cozy-border/70 text-[10px] font-medium text-cozy-cocoa">{kindNames[row.kind]}</span>
                    <span>{dateLabel(row)}</span>
                    {row.done && <span className="text-cozy-sage font-medium">已完成</span>}
                    {overdue(row,todayKey) && <span className="text-cozy-coral font-medium">已逾期</span>}
                  </div>
                  <p className="font-semibold truncate mt-1">{row.title.slice(0,140)}</p>
                  <Excerpt row={row} terms={queryTerms} />
                </div>
              ))}
              {!visible.length && <p className="text-center text-xs my-8 text-cozy-latte">暂无记录</p>}
            </div>
            {selected ? <Details key={rowKey(selected)} row={selected} today={todayKey}
              tomorrow={formatLocalDateKey(addDaysToDate(today,1))} close={onClose}/> :
              <div className="m-auto p-4 text-center text-cozy-latte space-y-3">
                <Search size={24} className="mx-auto text-cozy-peach/70"/>
                <p>{mode === "search" ? "没有匹配的记录" : day ? "这一天没有安排" : "这一周没有安排"}</p>
                {mode === "search" && <button className={button} onClick={clearFilters}>清除筛选</button>}
              </div>}
          </div>
          <footer className="px-4 py-2.5 flex items-center gap-3 text-xs text-cozy-latte bg-cozy-paper/90">
            <span role="status">共 {matches.length} 条</span>
            {pageCount > 1 && <>
              <button disabled={!current} className="px-2 py-0.5 rounded-lg border border-cozy-border bg-cozy-paper hover:bg-cozy-beige disabled:opacity-40 transition-colors" onClick={() => reset(current-1)}>上一页</button>
              <span className="font-display">{current+1} / {pageCount}</span>
              <button disabled={current+1 === pageCount} className="px-2 py-0.5 rounded-lg border border-cozy-border bg-cozy-paper hover:bg-cozy-beige disabled:opacity-40 transition-colors" onClick={() => reset(current+1)}>下一页</button>
            </>}
            <span className="ml-auto hidden sm:inline">↑ ↓ 选择　Enter 查看　Esc 关闭</span>
          </footer>
        </>}
      </div>
    </dialog>
  );
}
