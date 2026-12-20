/**
 * How sync waits while the server is failing (#235). Pure: the hook keeps the
 * state and passes in the clock.
 *
 * A server failure is an answer the server gave without judging the rows
 * (408, 429, 5xx), or a 401 that stays after the session was renewed. No
 * answer at all (offline) is not a server failure: sync keeps its normal
 * one-minute retry then, which costs the server nothing.
 */

/** First pause after a server failure (1 min). */
export const SERVER_BASE_BACKOFF_MS = 60_000;
/** Longest pause, also the cap for `Retry-After` (15 min). */
export const SERVER_MAX_BACKOFF_MS = 15 * 60_000;
/** A server that has failed this long while changes wait is shown as «Synk feilet». */
export const SERVER_FAILING_NOTICE_MS = 60 * 60_000;

export interface ServerHealth {
  /** Server failures in a row. */
  failures: number;
  /** When the current run of failures started (ms), or null when the server is fine. */
  failingSince: number | null;
  /** No automatic round before this time (ms). */
  nextAttemptAt: number;
}

export const HEALTHY: ServerHealth = { failures: 0, failingSince: null, nextAttemptAt: 0 };

/** How a sync round ended, as far as the server is concerned. */
export type RoundOutcome =
  | { kind: 'ok' }
  | { kind: 'offline' }
  | { kind: 'server'; retryAfter?: string | null };

/**
 * `Retry-After` in ms: either whole seconds or an HTTP date. Null when missing
 * or unreadable. Capped to `SERVER_MAX_BACKOFF_MS`, never negative.
 */
export function parseRetryAfter(value: string | null | undefined, now: number): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  let ms: number;
  if (/^\d+$/.test(trimmed)) ms = Number(trimmed) * 1000;
  else {
    const at = Date.parse(trimmed);
    if (Number.isNaN(at)) return null;
    ms = at - now;
  }
  return Math.min(Math.max(ms, 0), SERVER_MAX_BACKOFF_MS);
}

/** Pause after the `failures`-th server failure in a row: 1, 2, 4, 8 … 15 min. */
export function serverBackoffMs(failures: number): number {
  if (failures <= 0) return 0;
  return Math.min(SERVER_BASE_BACKOFF_MS * 2 ** (failures - 1), SERVER_MAX_BACKOFF_MS);
}

/**
 * The state after a round. A good answer or no network ends the run of
 * failures (offline is not the server's fault, and its notice would be wrong).
 * A server failure waits `Retry-After` when the server sent one, otherwise
 * the exponential pause.
 */
export function nextServerHealth(
  state: ServerHealth,
  outcome: RoundOutcome,
  now: number,
  { forced = false }: { forced?: boolean } = {},
): ServerHealth {
  if (outcome.kind !== 'server') return HEALTHY;
  // A manual retry that fails again keeps the pause it skipped, so tapping «Prøv igjen» never lengthens it.
  const failures = forced && state.failures > 0 ? state.failures : state.failures + 1;
  const retryAfter = parseRetryAfter(outcome.retryAfter, now);
  return {
    failures,
    failingSince: state.failingSince ?? now,
    nextAttemptAt: now + (retryAfter ?? serverBackoffMs(failures)),
  };
}

/** True when the server has failed long enough that the user should know. */
export function isServerFailing(state: Pick<ServerHealth, 'failingSince'>, now: number): boolean {
  return state.failingSince !== null && now - state.failingSince >= SERVER_FAILING_NOTICE_MS;
}
