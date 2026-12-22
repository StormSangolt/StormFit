import { act, renderHook } from '@testing-library/react-native';
import { AppState } from 'react-native';

import type { AppDb } from '@/db';
import { seedExerciseLibrary } from '@/modules/exercises';
import {
  HEALTHY,
  nextServerHealth,
  parseRetryAfter,
  pullOwnData,
  pushOutbox,
  readOutbox,
  type RemoteResult,
  type RemoteSnapshot,
  type RemoteStore,
  SERVER_MAX_BACKOFF_MS,
  type ServerHealth,
  SYNC_ERRORS,
  useOutboxSync,
  useSyncStatus,
} from '@/modules/sync';
import { finishWorkout, getWorkoutView, startWorkoutFromPlan, updateSet, type RepositoryDeps } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-10T17:00:00.000Z');
const MIN = 60_000;
const library = TEST_EXERCISES;

const EMPTY: RemoteSnapshot = {
  exercises: [],
  routines: [],
  routineExercises: [],
  workouts: [],
  workoutExercises: [],
  sets: [],
  bodyMeasurements: [],
  tombstones: [],
};

async function dbWithOneWorkout(): Promise<AppDb> {
  const db = await createTestDb();
  seedExerciseLibrary(db, library);
  let n = 0;
  const deps: RepositoryDeps = { db, now: () => T0, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
  const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
  if (!started.ok) throw new Error(started.code);
  const set = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!;
  updateSet(deps, set.id, { weightKg: 80, reps: 8 }, true);
  finishWorkout(deps, USER, started.value);
  return db;
}

/** A server that answers every write with `answer()` and counts the requests. */
function server(answer: () => RemoteResult) {
  let requests = 0;
  const remote: RemoteStore = {
    async upsert() {
      requests++;
      return answer();
    },
    async remove() {
      requests++;
      return answer();
    },
    async refreshSession() {
      return { ok: true };
    },
  };
  return { remote, requests: () => requests };
}

/** Runs sync and the Profile status together, like the app does. */
async function renderSync(db: AppDb, remote: RemoteStore) {
  return renderHook(() => {
    useOutboxSync(db, remote, USER);
    return useSyncStatus(db, USER);
  });
}

const advance = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));

describe('#235 sync pauses while the server is failing', () => {
  let db: AppDb;
  const appState = Object.getOwnPropertyDescriptor(AppState, 'currentState');

  beforeEach(async () => {
    db = await dbWithOneWorkout();
    jest.useFakeTimers({ now: T0 });
    // Sync retries every minute only while the app is in the foreground.
    Object.defineProperty(AppState, 'currentState', { value: 'active', configurable: true, writable: true });
  });

  afterEach(() => {
    if (appState) Object.defineProperty(AppState, 'currentState', appState);
    jest.useRealTimers();
  });

  test('Given the server answers 503 with Retry-After: 120, then nothing new is sent before 120 s have passed', async () => {
    const cloud = server(() => ({ ok: false, message: 'down', status: 503, retryAfter: '120' }));
    const view = await renderSync(db, cloud.remote);
    await advance(0);
    expect(cloud.requests()).toBe(1);

    await advance(119_000);
    expect(cloud.requests()).toBe(1);

    await advance(61_000);
    expect(cloud.requests()).toBe(2);
    await view.unmount();
  });

  test('Given the server answers 500 several times in a row, then the pause doubles up to 15 min', () => {
    let state: ServerHealth = HEALTHY;
    const pauses: number[] = [];
    for (let i = 0; i < 7; i++) {
      const now = T0.getTime() + i * 60 * MIN;
      state = nextServerHealth(state, { kind: 'server', retryAfter: null }, now);
      pauses.push((state.nextAttemptAt - now) / MIN);
    }
    expect(pauses).toEqual([1, 2, 4, 8, 15, 15, 15]);
    expect(state.failingSince).toBe(T0.getTime());
    // A good answer, or no network at all, ends the pause.
    expect(nextServerHealth(state, { kind: 'ok' }, T0.getTime())).toEqual(HEALTHY);
    expect(nextServerHealth(state, { kind: 'offline' }, T0.getTime())).toEqual(HEALTHY);
    // A manual retry that fails again does not lengthen the pause.
    expect(nextServerHealth(state, { kind: 'server' }, T0.getTime(), { forced: true }).failures).toBe(state.failures);
  });

  test('Given Retry-After as seconds or an HTTP date, then it is read and capped to 15 min', () => {
    const now = T0.getTime();
    expect(parseRetryAfter('120', now)).toBe(120_000);
    expect(parseRetryAfter(new Date(now + 30_000).toUTCString(), now)).toBe(30_000);
    expect(parseRetryAfter('86400', now)).toBe(SERVER_MAX_BACKOFF_MS);
    expect(parseRetryAfter('soon', now)).toBeNull();
    expect(parseRetryAfter(null, now)).toBeNull();
  });

  test('Given push gets 503, then the round reports a server failure; with no answer it does not', async () => {
    const down = await pushOutbox(db, server(() => ({ ok: false, message: 'down', status: 503, retryAfter: '30' })).remote, undefined, USER);
    expect(down).toMatchObject({ failedCode: SYNC_ERRORS.pushFailed.code, server: { retryAfter: '30' } });

    const offline = await pushOutbox(db, server(() => ({ ok: false, message: 'Network request failed', status: null })).remote, undefined, USER);
    expect(offline.failedCode).toBe(SYNC_ERRORS.pushFailed.code);
    expect(offline.server).toBeUndefined();
  });

  test('Given push still gets 401 after the session was renewed, then the round reports a server failure', async () => {
    const result = await pushOutbox(db, server(() => ({ ok: false, message: 'JWT invalid', status: 401 })).remote, undefined, USER);
    expect(result).toMatchObject({ failedCode: SYNC_ERRORS.sessionExpired.code, server: { retryAfter: null } });
    expect(readOutbox(db).every((r) => r.attempts === 0)).toBe(true);
  });

  test('Given pull gets 401, then the session is renewed and the pull is tried again', async () => {
    let fetches = 0;
    let refreshes = 0;
    const result = await pullOwnData(
      db,
      {
        async fetchOwnData() {
          fetches++;
          return fetches === 1 ? { ok: false, message: 'JWT expired', status: 401 } : { ok: true, data: EMPTY };
        },
        async refreshSession() {
          refreshes++;
          return { ok: true };
        },
      },
      USER,
    );
    expect(result.ok).toBe(true);
    expect(fetches).toBe(2);
    expect(refreshes).toBe(1);
  });

  test('Given pull gets 503, then the failure carries the status and Retry-After', async () => {
    const result = await pullOwnData(
      db,
      { fetchOwnData: async () => ({ ok: false, message: 'down', status: 503, retryAfter: '60' }) },
      USER,
    );
    expect(result).toEqual({ ok: false, code: SYNC_ERRORS.pullFailed.code, status: 503, retryAfter: '60' });
  });

  test('Given the server has failed for over an hour while changes wait, then Profile shows «Synk feilet», and «Prøv igjen» sends right away', async () => {
    let healthy = false;
    const cloud = server(() => (healthy ? { ok: true } : { ok: false, message: 'down', status: 500 }));
    const view = await renderSync(db, cloud.remote);
    await advance(0);
    expect(view.result.current.notice).toBeNull();

    await advance(59 * MIN);
    expect(view.result.current.notice).toBeNull();

    await advance(2 * MIN);
    // One workout with one exercise and one set: three changed rows.
    expect(view.result.current.notice).toEqual({ kind: 'failed', count: 3 });

    const before = cloud.requests();
    await act(async () => view.result.current.retry());
    await advance(0);
    expect(cloud.requests()).toBe(before + 1);

    // When the server is back, the next round sends everything and the notice goes away.
    healthy = true;
    await act(async () => view.result.current.retry());
    await advance(0);
    expect(readOutbox(db)).toHaveLength(0);
    expect(view.result.current.notice).toBeNull();
    await view.unmount();
  });

  test('Given pull gets 503 with Retry-After: 300, then sync pauses until it has passed and then pulls again', async () => {
    const cloud = server(() => ({ ok: true }));
    let pulls = 0;
    const remote = {
      ...cloud.remote,
      async fetchOwnData() {
        pulls++;
        return { ok: false as const, message: 'down', status: 503, retryAfter: '300' };
      },
    };
    const view = await renderSync(db, remote);
    await advance(0);
    expect(pulls).toBe(1);

    await advance(4 * MIN);
    expect(pulls).toBe(1);

    await advance(2 * MIN);
    // The wanted pull is done in the first round after the pause.
    expect(pulls).toBe(2);
    await view.unmount();
  });

  test('Given the phone is offline, then no failure is shown and sync keeps trying every minute', async () => {
    const cloud = server(() => ({ ok: false, message: 'Network request failed', status: null }));
    const view = await renderSync(db, cloud.remote);
    await advance(0);
    await advance(120 * MIN);
    expect(view.result.current.notice).toBeNull();
    expect(cloud.requests()).toBeGreaterThanOrEqual(120);
    await view.unmount();
  });
});
