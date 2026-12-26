import { useSyncExternalStore } from "react";

function midnight(now: Date) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

let today = midnight(new Date());
let timer: number | undefined;
const listeners = new Set<() => void>();

function refresh() {
  window.clearTimeout(timer);
  const now = new Date();
  const day = midnight(now);
  if (day.getTime() !== today.getTime()) {
    today = day;
    listeners.forEach((notify) => notify());
  }
  // Local calendar days can be shorter or longer than 24 hours.
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  timer = window.setTimeout(refresh, next.getTime() - now.getTime());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  if (listeners.size === 1) {
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
  }
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    }
  };
}

/** Shared local date. Consumers must not mutate the returned Date. */
export function useLocalDay() {
  return useSyncExternalStore(subscribe, () => today);
}
