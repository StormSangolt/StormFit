/** Hook that runs push and pull after writes, on retry and when the app comes to the foreground. */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import type { AppDb } from '@/db';
import { dbChanges } from '@/db/useDbQuery';
import { log } from '@/lib/log';
import { APP_ERRORS, codeOf } from '@/lib/result';

import { SYNC_ERRORS } from './errors';
import { classifySyncError, resetTransportFailedOutbox } from './outbox';
import { pullOwnData, type PullSource } from './pull';
import { pushOutbox, type RemoteStore } from './push';
import { HEALTHY, nextServerHealth, type RoundOutcome, type ServerHealth } from './serverHealth';
import { notifySyncStatus, setServerFailingSince, subscribeSyncTrigger } from './status';

/** Wait this long after a write, so a burst of taps is one push. */
const AFTER_WRITE_MS = 3_000;
/** Try again this often while the app is open (also picks up a network that came back). */
const RETRY_MS = 60_000;
/** Minimum time between automatic foreground pulls, so quick app switches stay cheap. */
const FOREGROUND_PULL_COOLDOWN_MS = 5 * 60_000;

export type SyncRemote = RemoteStore & Partial<PullSource>;

/** A failed pull as a round outcome: the server failed only when it answered (offline has no status). */
function pullOutcome(code: string, status: number | null, retryAfter: string | null): RoundOutcome {
  if (code === SYNC_ERRORS.sessionExpired.code) return { kind: 'server', retryAfter };
  if (status === null) return { kind: 'offline' };
  return classifySyncError(status) === 'transport' ? { kind: 'server', retryAfter } : { kind: 'ok' };
}

/**
 * Syncs with Supabase while a user is signed in: pushes the outbox at start,
 * on foreground, shortly after local writes, and every minute; pulls own
 * workouts and routines at start and (with a 5 min cooldown) on foreground so
 * a fresh install or second device receives all history. Logging never waits for this.
 *
 * While the server is failing (408, 429, 5xx, or 401 after renewal), automatic
 * rounds pause: `Retry-After` when sent, else 1, 2, 4 … 15 min. «Synk nå» /
 * «Prøv igjen» ignores the pause (#235).
 *
 * `afterPull` runs right after each successful pull, for local follow-up on pulled rows. Pass a
 * stable function that does not throw.
 * `beforePull` runs right before each pull, for the exercises the pulled rows point to; the pull
 * waits for it. `force` asks the server even if it was asked recently: on «Synk nå», and when a pull left out rows
 * with an unknown exercise. It gives true when it stored something, and the rows are then pulled again at once.
 * It must not reject.
 */
export function useOutboxSync(
  db: AppDb,
  remote: SyncRemote | null,
  userId: string | undefined,
  afterPull?: (userId: string) => void,
  beforePull?: (force: boolean) => Promise<boolean>,
) {
  useEffect(() => {
    if (!remote || !userId) return;
    let running = false;
    let again = false;
    let pendingPull = false;
    let lastPullAt = 0;
    let soon: ReturnType<typeof setTimeout> | undefined;
    let health: ServerHealth = HEALTHY;
    let forceNext = false;
    let cancelled = false;

    const run = async (shouldPull: boolean, force = false) => {
      if (cancelled) return;
      if (!force && Date.now() < health.nextAttemptAt) {
        // Pausing for a failing server. Still notify, so «Synk feilet» shows on time.
        if (shouldPull) pendingPull = true;
        notifySyncStatus();
        return;
      }
      if (running) {
        again = true;
        if (shouldPull) pendingPull = true;
        // A manual retry during a round must not be lost if that round ends in a pause.
        if (force) forceNext = true;
        return;
      }
      running = true;
      let forced = force;
      // A manual «Synk nå» / «Prøv igjen» fetches everything once, in case anything was missed.
      let fullPull = force;
      let doPull = shouldPull || pendingPull;
      pendingPull = false;
      try {
        do {
          again = false;
          const result = await pushOutbox(db, remote, undefined, userId, () => !cancelled);
          if (cancelled) return;
          if (result.failedCode) {
            log.warn('Sync stopped; will retry', {
              code: result.failedCode,
              flow: 'sync',
              operation: 'push',
              status: result.status ?? null,
              offline: result.offline ?? undefined,
            });
          }
          // Offline and «the server answered» both end a run of server failures, so only `server` matters here.
          let outcome: RoundOutcome = result.server ? { kind: 'server', retryAfter: result.server.retryAfter } : { kind: 'ok' };
          if (doPull && remote.fetchOwnData && outcome.kind !== 'server') {
            const { fetchOwnData, refreshSession } = remote;
            const pull = () =>
              pullOwnData(db, { fetchOwnData, refreshSession }, userId, { full: fullPull, isActive: () => !cancelled });
            await beforePull?.(fullPull);
            if (cancelled) return;
            let pulled = await pull();
            // Rows of an exercise added to the server lately: get the library now and pull them again.
            if (!cancelled && beforePull && !fullPull && pulled.ok && pulled.value.missingExercise > 0) {
              // The first pull may have queued rows for push.
              if (pulled.value.requeued > 0 || pulled.value.claimed > 0) again = true;
              const fetched = await beforePull(true);
              if (cancelled) return;
              if (fetched) pulled = await pull();
            }
            if (pulled.ok) {
              lastPullAt = Date.now();
              fullPull = false;
              if (cancelled) return;
              afterPull?.(userId);
              // A workout queued again by the pull (#242), or an old change it found the owner of, goes up in this run.
              if (pulled.value.requeued > 0 || pulled.value.claimed > 0) again = true;
            } else {
              log.warn('Pull failed; will retry', {
                code: pulled.code,
                flow: 'sync',
                operation: 'pull',
                status: pulled.status ?? null,
                offline: pulled.status === null ? true : undefined,
              });
              outcome = pullOutcome(pulled.code, pulled.status, pulled.retryAfter);
            }
            // A pull the server failed is tried again after the pause; other failures wait for the next foreground.
            doPull = outcome.kind === 'server';
          }
          if (cancelled) return;
          health = nextServerHealth(health, outcome, Date.now(), { forced });
          forced = false;
          setServerFailingSince(health.failingSince);
          if (health.failures > 0) {
            // Paused: keep a wanted pull for the first round after the pause.
            if (doPull) pendingPull = true;
            break;
          }
          doPull = pendingPull;
          pendingPull = false;
        } while (again || doPull);
      } catch (error) {
        log.error('Sync crashed', {
          code: codeOf(error, APP_ERRORS.runtime),
          error,
          flow: 'sync',
          operation: 'round',
        });
      } finally {
        running = false;
        if (!cancelled) notifySyncStatus();
      }
      if (forceNext && !cancelled) {
        forceNext = false;
        void run(pendingPull, true);
      }
    };

    void run(true);
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void run(false);
    }, RETRY_MS);
    const appState = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      // Returning to the app after airplane mode/bad signal should retry network failures right away.
      resetTransportFailedOutbox(db, userId);
      const pullDue = Date.now() - lastPullAt >= FOREGROUND_PULL_COOLDOWN_MS;
      void run(pullDue);
    });
    const unsubscribe = dbChanges().subscribe(() => {
      clearTimeout(soon);
      soon = setTimeout(() => void run(false), AFTER_WRITE_MS);
    });
    const unsubscribeTrigger = subscribeSyncTrigger(() => {
      clearTimeout(soon);
      void run(true, true);
    });
    return () => {
      cancelled = true;
      setServerFailingSince(null);
      clearInterval(timer);
      clearTimeout(soon);
      appState.remove();
      unsubscribe();
      unsubscribeTrigger();
    };
  }, [db, remote, userId, afterPull, beforePull]);
}
