import type { AppDb } from '@/db';
import { outbox } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import { enqueue, pushOutbox, readOutbox } from '@/modules/sync';
import { getWorkoutView, startWorkoutFromPlan } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';
import { createFakeCloud } from '@/test/fakeCloud';

const T0 = new Date('2026-12-12T17:00:00.000Z');
const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const ENTITY = 'workouts.sets';
const library = TEST_EXERCISES;
/** A set that exists locally, so sync does not drop its queued rows as stale. */
let SET: string;

describe('#172 one waiting version per row in the sync queue', () => {
  let db: AppDb;
  let clock: Date;
  let n: number;
  const now = () => clock;

  beforeEach(async () => {
    db = await createTestDb();
    clock = T0;
    n = 0;
    seedExerciseLibrary(db, library);
    let id = 0;
    const deps = { db, now, newId: () => `00000000-0000-4000-8000-${String(++id).padStart(12, '0')}` };
    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 1 }] });
    if (!started.ok) throw new Error(started.code);
    SET = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!.id;
    db.delete(outbox).run(); // only the rows each test queues
  });

  const queueSet = (reps: number, op: 'upsert' | 'delete' = 'upsert') =>
    enqueue(db, {
      id: `row-${++n}`,
      userId: USER,
      entity: ENTITY,
      entityId: SET,
      op,
      payload: op === 'upsert' ? { id: SET, reps } : { id: SET },
      createdAt: clock,
    });

  test('Given a waiting upsert for a set, when the set changes again, then one upsert with the newest values is waiting', () => {
    queueSet(5);
    queueSet(6);
    queueSet(7);

    const queued = readOutbox(db);
    expect(queued).toHaveLength(1);
    expect(JSON.parse(queued[0]!.payload)).toEqual({ id: SET, reps: 7 });
  });

  test('Given an older version failed to send, when a newer version is sent, then the older version is never sent afterwards', async () => {
    const server = createFakeCloud({ foreignKeys: false });
    queueSet(5);
    server.failNextUpserts(1);
    await pushOutbox(db, server.remote, now, USER);
    expect(readOutbox(db)[0]!.attempts).toBe(1);

    queueSet(6); // merged into the failed row, which is due again
    await pushOutbox(db, server.remote, now, USER);
    clock = new Date(T0.getTime() + 60 * 60_000); // long after any backoff
    await pushOutbox(db, server.remote, now, USER);

    expect(server.table(ENTITY).get(SET)).toEqual({ id: SET, reps: 6 });
    expect(server.sent.map((r) => r.reps)).toEqual([5, 6]);
    expect(readOutbox(db)).toHaveLength(0);
  });

  test('Given a queue from before this fix with an old version in backoff, when sync runs, then the server ends with the newest version', async () => {
    const server = createFakeCloud({ foreignKeys: false });
    const row = (id: string, seq: number, reps: number, nextRetryAt: Date | null) => ({
      id,
      seq,
      entity: ENTITY,
      entityId: SET,
      op: 'upsert' as const,
      payload: JSON.stringify({ id: SET, reps }),
      createdAt: T0,
      userId: USER,
      attempts: nextRetryAt ? 1 : 0,
      lastError: nextRetryAt ? 'Service Unavailable' : null,
      nextRetryAt,
    });
    db.insert(outbox)
      .values([row('old', 1, 5, new Date(T0.getTime() + 15_000)), row('new', 2, 6, null)])
      .run();

    await pushOutbox(db, server.remote, now, USER);
    clock = new Date(T0.getTime() + 60 * 60_000);
    await pushOutbox(db, server.remote, now, USER);

    expect(server.table(ENTITY).get(SET)).toEqual({ id: SET, reps: 6 });
    expect(server.sent.map((r) => r.reps)).toEqual([6]);
    expect(readOutbox(db)).toHaveLength(0);
  });

  test('Given a set deleted and brought back with «Angre», then the delete is sent before the upsert', () => {
    queueSet(5);
    queueSet(0, 'delete');
    queueSet(5);

    expect(readOutbox(db).map((r) => r.op)).toEqual(['upsert', 'delete', 'upsert']);
  });

  test('Given a set changed while its upsert is being sent, when the send succeeds, then the newer version stays queued and is sent next', async () => {
    const server = createFakeCloud({ foreignKeys: false });
    queueSet(5);
    server.whileSending(() => queueSet(6));

    const result = await pushOutbox(db, server.remote, now, USER);

    expect(server.table(ENTITY).get(SET)).toEqual({ id: SET, reps: 6 });
    expect(server.sent.map((r) => r.reps)).toEqual([5, 6]);
    expect(readOutbox(db)).toHaveLength(0);
    expect(result.pushed).toBe(1); // one queued row, removed once
  });
});
