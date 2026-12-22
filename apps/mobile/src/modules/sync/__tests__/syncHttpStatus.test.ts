import type { SupabaseClient } from '@supabase/supabase-js';

import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import {
  pushOutbox,
  readOutbox,
  type RemoteResult,
  type RemoteStore,
  summarizeSyncProblems,
  supabaseRemote,
  SYNC_ERRORS,
} from '@/modules/sync';
import { deleteWorkout, finishWorkout, getWorkoutView, startWorkoutFromPlan, updateSet, type RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-10T17:00:00.000Z');
const library = TEST_EXERCISES;

type Call = { op: 'upsert' | 'remove'; entity: string; ids: string[] };
/** Decides the answer to one request; `undefined` means the server stores the rows. */
type Responder = (call: Call) => RemoteResult | undefined;

/** A server that records every request and answers with `respond`. */
function fakeServer(respond: Responder) {
  const calls: Call[] = [];
  const stored = new Set<string>();
  let refreshes = 0;
  let refreshResult: RemoteResult = { ok: true };
  const answer = (call: Call): RemoteResult => {
    calls.push(call);
    const result = respond(call);
    if (result) return result;
    for (const id of call.ids) {
      if (call.op === 'upsert') stored.add(id);
      else stored.delete(id);
    }
    return { ok: true };
  };
  const remote: RemoteStore = {
    async upsert(entity, rows) {
      return answer({ op: 'upsert', entity, ids: rows.map((r) => String(r.id)) });
    },
    async remove(entity, ids) {
      return answer({ op: 'remove', entity, ids });
    },
    async refreshSession() {
      refreshes++;
      return refreshResult;
    },
  };
  return {
    remote,
    calls,
    stored,
    refreshes: () => refreshes,
    failRefresh: (result: RemoteResult) => void (refreshResult = result),
  };
}

const workoutRequests = (calls: Call[]) => calls.filter((c) => c.entity === 'workouts.workouts');

describe('#176 sync errors are classified by HTTP status', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;
  const now = () => clock;

  beforeEach(async () => {
    db = await createTestDb();
    clock = T0;
    let n = 0;
    deps = { db, now, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    seedExerciseLibrary(db, library);
  });

  /** Logs and finishes a workout with one set. Returns its id. */
  function logWorkout(minutesLater: number): string {
    clock = new Date(T0.getTime() + minutesLater * 60_000);
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    const set = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!;
    updateSet(deps, set.id, { weightKg: 80, reps: 8 }, true);
    finishWorkout(deps, USER, started.value);
    return started.value;
  }

  const problems = () => summarizeSyncProblems(readOutbox(db), clock);

  test('Given a batch that fails with 503 or 401, then no single rows are sent and the rows are not shown as rejected', async () => {
    for (const status of [503, 401]) {
      db = await createTestDb();
      deps = { ...deps, db };
      seedExerciseLibrary(db, library);
      logWorkout(0);
      logWorkout(60);
      const server = fakeServer(() => ({ ok: false, message: 'nope', status }));
      server.failRefresh({ ok: false, message: 'Invalid Refresh Token', status: 400, retryAfter: null });

      const result = await pushOutbox(db, server.remote, now, USER);

      expect(server.calls).toHaveLength(1);
      expect(server.calls[0]!.ids).toHaveLength(2);
      expect(result.failedCode).toBe(status === 503 ? SYNC_ERRORS.pushFailed.code : SYNC_ERRORS.sessionExpired.code);
      expect(readOutbox(db).every((r) => r.attempts === 0 && r.lastError === null && r.nextRetryAt === null)).toBe(true);
      expect(problems().notice).toBeNull();
    }
  });

  test('Given a batch with one invalid row (400), then the valid rows go through and only the invalid row is shown as failed', async () => {
    const bad = logWorkout(0);
    const good = logWorkout(60);
    const server = fakeServer((call) =>
      call.op === 'upsert' && call.ids.includes(bad) ? { ok: false, message: 'violates check constraint', status: 400 } : undefined,
    );

    const result = await pushOutbox(db, server.remote, now, USER);

    expect(result.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
    expect(server.stored.has(good)).toBe(true);
    expect(server.stored.has(bad)).toBe(false);
    const badRows = readOutbox(db).filter((r) => r.entityId === bad);
    expect(badRows).toHaveLength(1);
    expect(badRows[0]!.attempts).toBe(1);
    expect(badRows[0]!.lastError).toBe('REJECTED 400: violates check constraint');
    expect(problems().notice).toEqual({ kind: 'failed', count: 1 });
    expect(problems().byEntity.get(bad)).toBe('failed');
  });

  test('Given RLS refuses one row with 403, then the session is not renewed, that row is isolated and shown as failed, and the rest go through', async () => {
    const bad = logWorkout(0);
    const good = logWorkout(60);
    const server = fakeServer((call) =>
      call.op === 'upsert' && call.ids.includes(bad) ? { ok: false, message: 'new row violates row-level security policy', status: 403 } : undefined,
    );

    await pushOutbox(db, server.remote, now, USER);

    expect(server.refreshes()).toBe(0);
    expect(server.stored.has(good)).toBe(true);
    expect(problems().byEntity.get(bad)).toBe('failed');
    expect(readOutbox(db).filter((r) => r.entityId !== bad)).toEqual([]);
  });

  test('Given 401 and the session can be renewed, then the round goes on after one renewal and everything is sent', async () => {
    const ids = [logWorkout(0), logWorkout(60)];
    let expired = true;
    const server = fakeServer(() => (expired ? { ok: false, message: 'JWT expired', status: 401 } : undefined));
    server.remote.refreshSession = async () => {
      expired = false;
      return { ok: true };
    };

    const result = await pushOutbox(db, server.remote, now, USER);

    expect(result.failedCode).toBeUndefined();
    expect(readOutbox(db)).toEqual([]);
    for (const id of ids) expect(server.stored.has(id)).toBe(true);
    // One refused batch, then one batch per table: no request per row.
    expect(workoutRequests(server.calls)).toHaveLength(2);
  });

  test('Given 401 keeps coming after the session was renewed, then the round stops with «session expired» after one renewal', async () => {
    logWorkout(0);
    const server = fakeServer(() => ({ ok: false, message: 'JWT expired', status: 401 }));

    const result = await pushOutbox(db, server.remote, now, USER);

    expect(server.refreshes()).toBe(1);
    expect(result.failedCode).toBe(SYNC_ERRORS.sessionExpired.code);
    expect(readOutbox(db).every((r) => r.attempts === 0 && r.lastError === null)).toBe(true);
  });

  test('Given 401 and renewing the session fails on the network, then it counts as a network failure, not an expired session', async () => {
    logWorkout(0);
    const server = fakeServer(() => ({ ok: false, message: 'JWT expired', status: 401 }));
    server.failRefresh({ ok: false, message: 'Network request failed', status: null });

    const result = await pushOutbox(db, server.remote, now, USER);

    expect(result.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
  });

  test('Given 401 and the auth server answers 503 while renewing, then it counts as a network failure and the queue is untouched', async () => {
    logWorkout(0);
    const server = fakeServer(() => ({ ok: false, message: 'JWT expired', status: 401 }));
    server.failRefresh({ ok: false, message: 'HTTP 503', status: 503 });

    const result = await pushOutbox(db, server.remote, now, USER);

    expect(result.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
    expect(readOutbox(db).every((r) => r.attempts === 0 && r.lastError === null)).toBe(true);
  });

  test('Given 429, 408 or no status, then the round stops without marking rows', async () => {
    for (const status of [429, 408, undefined, null, 0]) {
      db = await createTestDb();
      deps = { ...deps, db };
      seedExerciseLibrary(db, library);
      logWorkout(0);
      logWorkout(60);
      const server = fakeServer(() => ({ ok: false, message: 'busy', status }));

      const result = await pushOutbox(db, server.remote, now, USER);

      expect(server.calls).toHaveLength(1);
      expect(result.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
      expect(readOutbox(db).every((r) => r.attempts === 0 && r.lastError === null)).toBe(true);
    }
  });

  test('Given the network fails while bad rows are being isolated, then the rows not yet judged are left unmarked', async () => {
    const bad = logWorkout(0);
    const second = logWorkout(60);
    let workoutCalls = 0;
    const server = fakeServer((call) => {
      if (call.entity !== 'workouts.workouts') return undefined;
      workoutCalls++;
      if (workoutCalls === 1) return { ok: false, message: 'violates check constraint', status: 400 };
      if (call.ids.includes(bad)) return { ok: false, message: 'violates check constraint', status: 400 };
      return { ok: false, message: 'Service Unavailable', status: 503 };
    });

    const result = await pushOutbox(db, server.remote, now, USER);

    expect(result.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
    const secondRows = readOutbox(db).filter((r) => r.entityId === second);
    expect(secondRows.length).toBeGreaterThan(0);
    expect(secondRows.every((r) => r.attempts === 0 && r.lastError === null)).toBe(true);
    expect(problems().byEntity.get(bad)).toBe('failed');
    expect(problems().byEntity.has(second)).toBe(false);
  });

  test('Given a rejected row, when a later round fails on the network, then the row is still shown as failed', async () => {
    const bad = logWorkout(0);
    let offline = false;
    const server = fakeServer((call) => {
      if (offline) return { ok: false, message: 'Network request failed', status: null };
      return call.ids.includes(bad) ? { ok: false, message: 'violates check constraint', status: 400 } : undefined;
    });
    await pushOutbox(db, server.remote, now, USER);
    expect(problems().byEntity.get(bad)).toBe('failed');

    offline = true;
    clock = new Date(clock.getTime() + 60 * 60_000); // past backoff, so the row is sent again
    await pushOutbox(db, server.remote, now, USER);

    expect(problems().notice).toEqual({ kind: 'failed', count: 1 });
    expect(readOutbox(db).find((r) => r.entityId === bad)!.lastError).toBe('REJECTED 400: violates check constraint');
  });

  test('Given a delete the server rejects with 400, then it is marked failed, and with 503 it is left unmarked', async () => {
    for (const status of [400, 503]) {
      db = await createTestDb();
      deps = { ...deps, db };
      seedExerciseLibrary(db, library);
      const id = logWorkout(0);
      let refuseDeletes = false;
      const server = fakeServer((call) =>
        refuseDeletes && call.op === 'remove' ? { ok: false, message: 'refused', status } : undefined,
      );
      await pushOutbox(db, server.remote, now, USER);
      expect(deleteWorkout(deps, USER, id).ok).toBe(true);
      refuseDeletes = true;

      await pushOutbox(db, server.remote, now, USER);

      const row = readOutbox(db).find((r) => r.op === 'delete')!;
      if (status === 400) expect(row.lastError).toBe('REJECTED 400: refused');
      else expect(row.lastError).toBeNull();
    }
  });
});

describe('#176 supabaseRemote passes on the HTTP status', () => {
  let signOuts: unknown[] = [];
  beforeEach(() => {
    signOuts = [];
  });

  function stubClient(
    answer: { error: { message: string } | null; status: number },
    refresh?: { message: string; status: number; name?: string } | null,
  ) {
    const chain = {
      upsert: () => chain,
      delete: () => chain,
      in: () => chain,
      then: (resolve: (value: typeof answer) => unknown) => Promise.resolve(answer).then(resolve),
    };
    return {
      schema: () => ({ from: () => chain }),
      auth: {
        refreshSession: async () => ({ data: {}, error: refresh ?? null }),
        signOut: async (options: unknown) => {
          signOuts.push(options);
          return { error: null };
        },
      },
    } as unknown as SupabaseClient;
  }

  test('Given PostgREST answers 403, then upsert and remove report status 403', async () => {
    const remote = supabaseRemote(stubClient({ error: { message: 'rls' }, status: 403 }));
    expect(await remote.upsert('workouts.sets', [{ id: 'a' }])).toEqual({ ok: false, message: 'rls', status: 403, retryAfter: null });
    expect(await remote.remove('workouts.sets', ['a'])).toEqual({ ok: false, message: 'rls', status: 403, retryAfter: null });
  });

  test('Given the request never got an answer (status 0), then the status is null', async () => {
    const remote = supabaseRemote(stubClient({ error: { message: 'TypeError: Network request failed' }, status: 0 }));
    expect(await remote.upsert('workouts.sets', [{ id: 'a' }])).toEqual({
      ok: false,
      message: 'TypeError: Network request failed',
      status: null,
      retryAfter: null,
    });
  });

  test('Given the refresh token is refused, then refreshSession reports the failure and signs out on this phone only; a network failure keeps the session', async () => {
    const ok = supabaseRemote(stubClient({ error: null, status: 201 }));
    expect(await ok.refreshSession!()).toEqual({ ok: true });
    const refused = supabaseRemote(stubClient({ error: null, status: 201 }, { message: 'Invalid Refresh Token', status: 400 }));
    expect(await refused.refreshSession!()).toEqual({ ok: false, message: 'Invalid Refresh Token', status: 400, retryAfter: null });
    const offline = supabaseRemote(stubClient({ error: null, status: 201 }, { message: 'Failed to fetch', status: 0 }));
    expect(await offline.refreshSession!()).toEqual({ ok: false, message: 'Failed to fetch', status: null, retryAfter: null });
    expect(signOuts).toEqual([{ scope: 'local' }]);
  });

  test('Given the auth server is down or rate limited while renewing, then the user stays signed in and the status is passed on', async () => {
    for (const status of [500, 502, 503, 504, 429, 408]) {
      const remote = supabaseRemote(stubClient({ error: null, status: 201 }, { message: `HTTP ${status}`, status }));
      expect(await remote.refreshSession!()).toEqual({ ok: false, message: `HTTP ${status}`, status, retryAfter: null });
    }
    expect(signOuts).toEqual([]);
  });

  test('Given another refresh changed the session meanwhile, then the user stays signed in and push tries again later', async () => {
    const remote = supabaseRemote(
      stubClient({ error: null, status: 201 }, { message: 'discarded', status: 409, name: 'AuthRefreshDiscardedError' }),
    );
    expect(await remote.refreshSession!()).toEqual({ ok: false, message: 'discarded', status: null });
    expect(signOuts).toEqual([]);
  });
});
