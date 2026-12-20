import type { AppDb } from '@/db';
import { exercises, sets } from '@/db/schema';
import { saveRoutine, startRoutine } from '@/modules/routines';
import {
  createRestTimer,
  getActiveWorkoutId,
  getWorkoutView,
  restSecondsFor,
  restStore,
  setExerciseRest,
  updateSet,
  type RepositoryDeps,
  type RestAlarm,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000099';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const flush = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

function fakeAlarm() {
  const cancelled: string[] = [];
  let n = 0;
  const alarm: RestAlarm = {
    schedule: () => Promise.resolve(`alarm-${++n}`),
    cancel: (id) => {
      cancelled.push(id);
      return Promise.resolve();
    },
  };
  return { alarm, cancelled };
}

describe('resuming the active workout after the app was closed completely', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let now: Date;

  beforeEach(async () => {
    db = await createTestDb();
    now = T0;
    deps = { db, now: () => now, newId: sequentialIds() };
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
  });

  /** Starts a routine, logs one set and starts the 120 s rest, like the app does when a set is ticked. */
  async function logOneSetAndRest() {
    const routine = saveRoutine(deps, USER, { name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });
    if (!routine.ok) throw new Error(routine.code);
    const started = startRoutine(deps, USER, routine.value);
    if (!started.ok) throw new Error(started.code);
    setExerciseRest(deps, USER, BENCH, 120);
    const set = getWorkoutView(db, started.value)!.exercises[0]!.sets[0]!;
    expect(updateSet(deps, set.id, { weightKg: 100, reps: 5 }, true).ok).toBe(true);
    const before = fakeAlarm();
    const timer = createRestTimer({ now: () => now, alarm: before.alarm, store: restStore(db) });
    timer.setUser(USER);
    timer.start(restSecondsFor(120)!, set.id);
    await flush();
    return { workoutId: started.value, setId: set.id, timer };
  }

  it('Given a routine with one set logged, when the app is closed and opened again, then the same workout opens and the set is stored exactly once', async () => {
    const { workoutId, setId } = await logOneSetAndRest();

    // A new app start reads only what is in the local database.
    expect(getActiveWorkoutId(db, USER)).toBe(workoutId);
    const view = getWorkoutView(db, workoutId)!;
    expect(view.exercises[0]!.sets).toHaveLength(3);
    expect(view.exercises[0]!.sets[0]).toMatchObject({ id: setId, weightKg: 100, reps: 5 });
    expect(view.exercises[0]!.sets[0]!.completedAt).not.toBeNull();
    expect(db.select().from(sets).all().filter((s) => s.weightKg === 100)).toHaveLength(1);
  });

  it('Given a 120 s rest, when the app is closed and opened again after 45 s, then the timer shows 75 s left and skipping it cancels the alarm', async () => {
    await logOneSetAndRest();

    now = at(45);
    const after = fakeAlarm();
    const reopened = createRestTimer({ now: () => now, alarm: after.alarm, store: restStore(db) });
    reopened.setUser(USER);

    expect(reopened.remainingS()).toBe(75);
    expect(reopened.get()!.totalS).toBe(120);
    reopened.skip();
    await flush();
    expect(after.cancelled).toEqual(['alarm-1']);
    expect(restStore(db).load()).toBeNull();
  });

  it('Given a 120 s rest, when the app is opened again after it ran out, then no timer is shown', async () => {
    await logOneSetAndRest();

    now = at(130);
    const reopened = createRestTimer({ now: () => now, alarm: fakeAlarm().alarm, store: restStore(db) });
    reopened.setUser(USER);

    expect(reopened.get()).toBeNull();
    expect(reopened.remainingS()).toBe(0);
    expect(restStore(db).load()).toBeNull();
  });

  it('Given a rest that was skipped before the app was closed, when it is opened again, then no timer is shown', async () => {
    await logOneSetAndRest();
    const timer = createRestTimer({ now: () => now, alarm: fakeAlarm().alarm, store: restStore(db) });
    timer.setUser(USER);
    timer.skip();

    const reopened = createRestTimer({ now: () => now, alarm: fakeAlarm().alarm, store: restStore(db) });
    reopened.setUser(USER);
    expect(reopened.get()).toBeNull();
  });

  it('Given a 120 s rest, when another user signs in on the phone after a restart, then they get no timer and the old alarm is cancelled', async () => {
    await logOneSetAndRest();

    now = at(30);
    const after = fakeAlarm();
    const reopened = createRestTimer({ now: () => now, alarm: after.alarm, store: restStore(db) });
    reopened.setUser(OTHER_USER);
    await flush();

    expect(reopened.get()).toBeNull();
    expect(after.cancelled).toEqual(['alarm-1']);
    expect(restStore(db).load()).toBeNull();
  });

  it('Given a running rest, when I sign out, then it stops and is not back after a restart', async () => {
    const { timer } = await logOneSetAndRest();

    timer.setUser(null);
    expect(timer.get()).toBeNull();

    const reopened = createRestTimer({ now: () => now, alarm: fakeAlarm().alarm, store: restStore(db) });
    reopened.setUser(USER);
    expect(reopened.get()).toBeNull();
  });

  it('Given a rest kept by the app version before this change (no user on it), when the app opens, then it is dropped', async () => {
    restStore(db).save({ endsAt: at(120), totalS: 120, sourceId: null, alarmId: 'old-alarm', userId: null });
    const after = fakeAlarm();
    const reopened = createRestTimer({ now: () => now, alarm: after.alarm, store: restStore(db) });
    reopened.setUser(USER);
    await flush();

    expect(reopened.get()).toBeNull();
    expect(after.cancelled).toEqual(['old-alarm']);
  });
});
