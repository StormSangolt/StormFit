/** Clears values the server refuses from old Hevy imports once per user at start (#166). */
import { useMemo } from 'react';

import type { RepositoryDeps } from '@/lib/deps';
import { log } from '@/lib/log';
import { attempt, ok } from '@/lib/result';
import { clearRejectedValues, WORKOUT_ERRORS } from '@/modules/workout';

/**
 * Runs during render, before `useAdoptLocalUser` and `useOutboxSync`: offline data is cleared before it
 * moves to the account, and the first push sends the cleared rows. A failure changes nothing, is
 * logged, and is tried again at the next start.
 */
export function useClearRejectedValues(deps: RepositoryDeps, userId: string | undefined, offlineUserId: string): void {
  useMemo(() => {
    if (!userId) return;
    for (const id of new Set([userId, offlineUserId])) {
      const cleared = attempt(() => ok(clearRejectedValues(deps, id)), WORKOUT_ERRORS.clearRejectedFailed, {
        flow: 'workout',
        operation: 'clearRejectedValues',
      });
      if (cleared.ok && cleared.value.sets + cleared.value.titles > 0) {
        log.info('Cleared values the server refuses', {
          flow: 'workout',
          operation: 'clearRejectedValues',
          fields: { sets: cleared.value.sets, titles: cleared.value.titles },
        });
      }
    }
  }, [deps, userId, offlineUserId]);
}
