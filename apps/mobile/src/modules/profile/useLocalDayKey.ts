import { useEffect, useReducer } from 'react';
import { AppState } from 'react-native';

import { localDateKey } from './calendar';

/**
 * Current local calendar day key (`YYYY-MM-DD`), recomputed on every render
 * (including when the tab regains focus) and when the app returns to foreground,
 * so week/streak summaries roll over cleanly across midnight and Monday.
 */
export function useLocalDayKey(now: () => Date): string {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') rerender();
    });
    return () => sub.remove();
  }, []);
  return localDateKey(now());
}
