import { useMemo } from 'react';

import type { AppDb } from '@/db';

import { BUNDLED_EXERCISES } from './bundledExercises';
import { seedExerciseLibrary } from './library';

/**
 * Seeds the bundled exercise library (local Hevy list when present, otherwise
 * the neutral starter list) into local SQLite once migrations have run.
 * Synchronous and idempotent (a cheap hash check when already seeded), so it
 * runs once per `enabled` change during render instead of in an effect.
 */
export function useExerciseLibrarySeed(db: AppDb, enabled: boolean): { ready: boolean; error: Error | null } {
  return useMemo(() => {
    if (!enabled) return { ready: false, error: null };
    try {
      seedExerciseLibrary(db, BUNDLED_EXERCISES);
      return { ready: true, error: null };
    } catch (e) {
      return { ready: false, error: e instanceof Error ? e : new Error(String(e)) };
    }
  }, [db, enabled]);
}
