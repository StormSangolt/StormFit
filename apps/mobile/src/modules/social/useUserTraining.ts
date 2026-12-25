/** Loads the workouts and numbers on a profile (#271): both at once, then more workouts a page at a time. */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Result } from '@/lib/result';

import type { ProfileStats, WorkoutCursor, WorkoutPage } from './userWorkouts';

export interface TrainingLoaders {
  /** Both must keep their identity between renders: a new function loads again. */
  loadWorkouts: (after: WorkoutCursor | null) => Promise<Result<WorkoutPage>>;
  loadStats: () => Promise<Result<ProfileStats>>;
}

interface Training extends WorkoutPage {
  stats: ProfileStats;
}

/** Loads nothing until `enabled`, and forgets everything when it is turned off. */
export function useUserTraining(enabled: boolean, { loadWorkouts, loadStats }: TrainingLoaders) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<Training> | null>(null);
  const [more, setMore] = useState<{ loading: boolean; failedCode: string | null }>({ loading: false, failedCode: null });
  /** Changes on every new start, so an answer to an earlier one is dropped. */
  const run = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    if (!enabled) return undefined;
    const current = ++run.current;
    void Promise.all([loadWorkouts(null), loadStats()]).then(([page, stats]) => {
      if (current !== run.current) return;
      if (!page.ok) setResult(page);
      else if (!stats.ok) setResult(stats);
      else setResult({ ok: true, value: { ...page.value, stats: stats.value } });
    });
    return () => {
      run.current += 1;
      busy.current = false;
      setResult(null);
      setMore({ loading: false, failedCode: null });
    };
  }, [enabled, loadWorkouts, loadStats, attempt]);

  const next = result?.ok ? result.value.next : null;
  const loadMore = useCallback(async () => {
    if (!next || busy.current) return;
    busy.current = true;
    const current = run.current;
    setMore({ loading: true, failedCode: null });
    const page = await loadWorkouts(next);
    if (current !== run.current) return;
    busy.current = false;
    setMore({ loading: false, failedCode: page.ok ? null : page.code });
    if (!page.ok) return;
    setResult((shown) => {
      if (!shown?.ok) return shown;
      // A workout whose time was changed in between can come on both pages.
      const known = new Set(shown.value.items.map((item) => item.workoutId));
      const added = page.value.items.filter((item) => !known.has(item.workoutId));
      return { ok: true, value: { ...shown.value, items: [...shown.value.items, ...added], next: page.value.next } };
    });
  }, [next, loadWorkouts]);

  return { result, more, loadMore, retry: () => setAttempt((n) => n + 1) };
}
