/** Hook that moves offline-mode data to the signed-in account before sync runs; sync waits for `ready`. */
import { useCallback, useMemo, useState } from 'react';

import type { AppDb } from '@/db';
import { attempt, ok } from '@/lib/result';

import { adoptLocalUser } from './adopt';
import { SYNC_ERRORS } from './errors';

export interface AdoptState {
  /** True once offline data has been adopted (or adoption is not needed). Sync waits for this. */
  ready: boolean;
  /** Set when adoption failed; show it with `retry`. */
  errorCode: string | null;
  retry: () => void;
}

/**
 * Moves data saved in offline mode to the signed-in account before sync runs.
 * Synchronous and idempotent: on failure `ready` stays false so sync does not
 * push rows still owned by the offline user, and `retry` tries again.
 */
export function useAdoptLocalUser(
  db: AppDb,
  fromUserId: string,
  toUserId: string | undefined,
  enabled: boolean,
  adopt: typeof adoptLocalUser = adoptLocalUser,
): AdoptState {
  const [attemptCount, setAttemptCount] = useState(0);
  const retry = useCallback(() => setAttemptCount((n) => n + 1), []);

  const outcome = useMemo(() => {
    void attemptCount;
    if (!enabled || !toUserId || fromUserId === toUserId) return { ready: true, errorCode: null };
    const result = attempt(() => ok(adopt(db, fromUserId, toUserId)), SYNC_ERRORS.adoptFailed, {
      flow: 'sync',
      operation: 'adopt',
    });
    return result.ok ? { ready: true, errorCode: null } : { ready: false, errorCode: result.code };
  }, [db, fromUserId, toUserId, enabled, adopt, attemptCount]);

  return { ...outcome, retry };
}
