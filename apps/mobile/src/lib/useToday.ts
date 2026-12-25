/** Hook: the current local day for screens that stay open, rolling over at midnight and when the app comes back. */
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

const defaultNow = () => new Date();

function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Milliseconds from `now` to just after the next local midnight (DST-safe: built from calendar fields). */
export function msUntilNextLocalDay(now: Date): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return Math.max(1000, next.getTime() - now.getTime());
}

/**
 * A `Date` for "now" that keeps the same object for the whole local day, so periods built from it do not
 * re-query on every render. It moves to the new day at local midnight and when the app returns to the
 * foreground on a later day. With `override` (tests) it returns that and starts no timer or listener.
 */
export function useToday(override?: Date, now: () => Date = defaultNow): Date {
  const nowRef = useRef(now);
  useEffect(() => {
    nowRef.current = now;
  });
  const [today, setToday] = useState<Date>(() => override ?? now());

  useEffect(() => {
    if (override) return undefined;
    const refresh = () => {
      const current = nowRef.current();
      setToday((prev) => (sameLocalDay(prev, current) ? prev : current));
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      timer = setTimeout(() => {
        refresh();
        schedule();
      }, msUntilNextLocalDay(nowRef.current()));
    };
    // The day may already have changed between the first render and this effect.
    refresh();
    schedule();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub?.remove();
    };
  }, [override]);

  return override ?? today;
}
