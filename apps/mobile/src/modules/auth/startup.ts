import type { Session } from '@supabase/supabase-js';

import { fail, ok, type Result } from '@/lib/result';
import { log } from '@/lib/log';

import type { DevCredentials } from './devAutoSignIn';
import { AUTH_ERRORS } from './errors';

type SessionAnswer = Promise<{ data: { session: Session | null }; error: { message: string } | null }>;

export interface StartupDeps {
  getSession: () => SessionAnswer;
  /** Reads the session saved on the phone, without the network. */
  readStoredSession: () => Promise<Session | null>;
  signInWithPassword: (credentials: DevCredentials) => SessionAnswer;
  devCredentials: DevCredentials | null;
  /** How long to wait for an answer before showing the error page. */
  timeoutMs: number;
  /**
   * How long to wait for Supabase to renew an expired saved session before
   * starting with the saved one. The renewal goes on in the background.
   */
  refreshWaitMs: number;
}

export const STARTUP_TIMEOUT_MS = 15_000;
export const STARTUP_REFRESH_WAIT_MS = 3_000;

/**
 * Reads the saved session at startup (and signs in the dev user where allowed).
 * Never throws and never waits forever: a failure or no answer in time is a
 * coded result, so the app can show «Prøv igjen» instead of loading forever.
 *
 * Offline-first: a saved session is enough to start. When its access token has
 * expired, `getSession` tries to renew it over the network and can take ~30 s
 * without one (it retries), so the saved session is used after `refreshWaitMs`,
 * or as soon as the renewal gives up while it is still saved. Supabase keeps renewing in the
 * background; `onAuthStateChange` then updates or clears the session.
 */
export async function loadStartupSession(deps: StartupDeps): Promise<Result<Session | null>> {
  try {
    const answer = await withTimeout(readSession(deps), deps.timeoutMs);
    if (answer === 'timeout') {
      log.error('Startup session read timed out', { code: AUTH_ERRORS.startupTimedOut.code, flow: 'auth', operation: 'startup' });
      return fail(AUTH_ERRORS.startupTimedOut);
    }
    return answer;
  } catch (error) {
    log.error('Startup session read failed', { code: AUTH_ERRORS.startupFailed.code, error, flow: 'auth', operation: 'startup' });
    return fail(AUTH_ERRORS.startupFailed);
  }
}

async function readSession(deps: StartupDeps): Promise<Result<Session | null>> {
  if (await deps.readStoredSession()) return readSavedSession(deps);

  const { data, error } = await deps.getSession();
  if (error) {
    log.error('Startup session read failed', { code: AUTH_ERRORS.startupFailed.code, error, flow: 'auth', operation: 'startup' });
    return fail(AUTH_ERRORS.startupFailed);
  }
  if (data.session || !deps.devCredentials) return ok(data.session);

  // Dev builds against local Supabase only; see devAutoSignIn.ts. A failure here just shows sign-in.
  const result = await deps.signInWithPassword(deps.devCredentials);
  if (result.error) log.warn(`Dev auto sign-in failed: ${result.error.message}`, { flow: 'auth', operation: 'devAutoSignIn' });
  return ok(result.data.session);
}

async function readSavedSession(deps: StartupDeps): Promise<Result<Session | null>> {
  const answer = await withTimeout(
    deps.getSession().catch((error: unknown) => ({ data: { session: null }, error: toMessage(error) })),
    deps.refreshWaitMs,
  );
  if (answer !== 'timeout' && !answer.error && answer.data.session) return ok(answer.data.session);

  // No renewed session in time. Supabase removes the saved session when Auth
  // rejects the renewal (e.g. revoked refresh token); answers that never
  // reached Auth count as no network (lib/authRefreshGuard.ts). So what is
  // still saved decides: start with it, or show sign-in.
  const saved = await deps.readStoredSession();
  if (saved) {
    log.warn(answer === 'timeout' ? 'Session renewal is slow; starting with the saved session' : 'Session renewal failed; starting with the saved session', {
      flow: 'auth',
      operation: 'refresh',
    });
  }
  return ok(saved);
}

function toMessage(error: unknown): { message: string } {
  return { message: error instanceof Error ? error.message : String(error) };
}

async function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | 'timeout'> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), ms);
  });
  try {
    return await Promise.race([work, timedOut]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parses the session Supabase saved under its storage key. Returns null for
 * anything that is not a usable session (missing, broken JSON, no user or
 * refresh token), so the normal sign-in flow takes over.
 */
export function parseStoredSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value)) return null;
    const { access_token, refresh_token, expires_at, user } = value;
    if (typeof access_token !== 'string' || typeof refresh_token !== 'string' || !refresh_token) return null;
    if (typeof expires_at !== 'number' || !isRecord(user) || typeof user.id !== 'string') return null;
    return value as unknown as Session;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * The session to show after a Supabase auth event. Supabase reports «no
 * session» (`INITIAL_SESSION` with null) when renewal fails for lack of
 * network, while the session stays saved. That must not sign the user out
 * offline, so null counts only on sign-out or once nothing is saved anymore.
 */
export function sessionAfterAuthEvent(event: string, next: Session | null, saved: Session | null): Session | null {
  if (next || event === 'SIGNED_OUT') return next;
  return saved;
}
