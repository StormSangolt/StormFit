import { renderHook, waitFor } from '@testing-library/react-native';
import { eq } from 'drizzle-orm';

import starterExercises from '@/assets/data/starter-exercises.json';
import type { AppDb } from '@/db';
import { exerciseRest, exercises, sets, workoutExercises } from '@/db/schema';
import { type HevyExerciseTemplate, searchExercises, seedExerciseLibrary, starterReplacements } from '@/modules/exercises';
import { planHevyImport } from '@/modules/hevyImport';
import { getRoutine, saveRoutine } from '@/modules/routines';
import { adoptLocalUser, pullOwnData, pushOutbox, readOutbox, useOutboxSync, writeAndQueue } from '@/modules/sync';
import {
  addExercisesToWorkout,
  addSet,
  deleteWorkout,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  setExerciseRest,
  updateSet,
} from '@/modules/workout';
import { createFakeCloud } from '@/test/fakeCloud';
import { createTestDb } from '@/test/createTestDb';

import { moveStarterExercises, tryMoveStarterExercises, useMoveStarterExercises } from '../moveStarterExercises';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-0000000000aa';
const OTHER_USER = '00000000-0000-4000-8000-0000000000bb';
const OFFLINE_USER = '00000000-0000-4000-8000-000000000001';
const STARTER = starterExercises as HevyExerciseTemplate[];
const starterId = (title: string) => STARTER.find((e) => e.title === title)!.uuid;

/** Made-up stand-ins for the Hevy list: same names as the starter list, own ids. */
const hevy = (n: number, title: string, type: string): HevyExerciseTemplate => ({
  uuid: `f0000000-0000-4000-8000-0000000009${String(n).padStart(2, '0')}`,
  id: `full-${n}`,
  title,
  type,
  primary_muscle_group: 'chest',
  secondary_muscle_groups: [],
  equipment: 'barbell',
});
const FULL: HevyExerciseTemplate[] = [
  ...STARTER.filter((e) => !['Pull Up', 'Triceps Pushdown (Cable)'].includes(e.title)).map((e, i) => hevy(i, e.title, e.type)),
  hevy(50, 'Pull Up', 'reps_only'),
  hevy(51, 'Pull Up (Weighted)', 'bodyweight_weighted'),
  hevy(52, 'Triceps Pushdown', 'weight_reps'),
];
const fullId = (title: string) => FULL.find((e) => e.title === title)!.uuid;

describe('starter exercises replaced by the Hevy list (#142)', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = new Date('2026-12-01T17:00:00.000Z');
    let n = 0;
    deps = { db, now: () => clock, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    seedExerciseLibrary(db, STARTER);
  });

  /** One finished workout; every entry is an exercise with its sets. */
  function log(userId: string, blocks: [exerciseId: string, ...{ weightKg?: number; reps: number }[]][]): string {
    const id = startEmptyWorkout(deps, userId);
    addExercisesToWorkout(deps, userId, id, blocks.map(([exerciseId]) => exerciseId));
    getWorkoutView(db, id)!.exercises.forEach((e, i) => {
      for (const values of blocks[i]!.slice(1) as { weightKg?: number; reps: number }[]) {
        updateSet(deps, addSet(deps, e.id), values, true);
      }
    });
    clock = new Date(clock.getTime() + 3_600_000);
    expect(finishWorkout(deps, userId, id).ok).toBe(true);
    return id;
  }

  const exerciseIds = (workoutId: string) => getWorkoutView(db, workoutId)!.exercises.map((e) => e.exerciseId);

  test('Given the Hevy list is seeded over the starter list, when I list or search exercises, then each exercise is shown once', () => {
    expect(searchExercises(db)).toHaveLength(STARTER.length);
    expect(starterReplacements(db).size).toBe(0);

    seedExerciseLibrary(db, FULL);

    expect(starterReplacements(db).size).toBe(STARTER.length);
    expect(searchExercises(db).map((e) => e.id).sort()).toEqual(FULL.map((e) => e.uuid).sort());
    expect(searchExercises(db, { query: 'bench press barbell' }).map((e) => e.id)).toEqual([fullId('Bench Press (Barbell)')]);
  });

  test('Given a starter exercise without a match of the right type, then it stays in the list', () => {
    // Pull Up without the weighted one: moving could hide logged weight.
    seedExerciseLibrary(db, FULL.filter((e) => e.title !== 'Pull Up (Weighted)' && e.title !== 'Plank'));

    const replaced = starterReplacements(db);
    expect(replaced.has(starterId('Pull Up'))).toBe(false);
    expect(replaced.has(starterId('Plank'))).toBe(false);
    expect(searchExercises(db, { query: 'plank' }).map((e) => e.id)).toEqual([starterId('Plank')]);
  });

  test('Given a workout, a note, a routine and a rest time on starter exercises, when they are moved, then nothing is lost and all point at the Hevy exercise', () => {
    const bench = starterId('Bench Press (Barbell)');
    const pushdown = starterId('Triceps Pushdown (Cable)');
    const workoutId = log(USER, [[bench, { weightKg: 100, reps: 5 }, { weightKg: 90, reps: 8 }], [pushdown, { weightKg: 30, reps: 12 }]]);
    db.update(workoutExercises).set({ notes: 'Smalt grep' }).where(eq(workoutExercises.exerciseId, bench)).run();
    const routine = saveRoutine(deps, USER, { name: 'Push', exercises: [{ exerciseId: bench, targetSets: 3 }] });
    if (!routine.ok) throw new Error(routine.code);
    setExerciseRest(deps, USER, bench, 120);
    const setsBefore = db.select().from(sets).all();
    const queued = readOutbox(db);
    seedExerciseLibrary(db, FULL);

    expect(moveStarterExercises(db, USER)).toEqual({ workoutExercises: 2, routineExercises: 1, restTimes: 1 });

    const view = getWorkoutView(db, workoutId)!;
    expect(view.exercises.map((e) => [e.exerciseId, e.notes])).toEqual([
      [fullId('Bench Press (Barbell)'), 'Smalt grep'],
      [fullId('Triceps Pushdown'), null],
    ]);
    expect(db.select().from(sets).all()).toEqual(setsBefore);
    expect(getRoutine(db, USER, routine.value)!.exercises.map((e) => e.exerciseId)).toEqual([fullId('Bench Press (Barbell)')]);
    expect(db.select().from(exerciseRest).all()).toMatchObject([{ exerciseId: fullId('Bench Press (Barbell)'), restSec: 120 }]);
    // Nothing is queued by the move, and a second run finds nothing.
    expect(readOutbox(db)).toEqual(queued);
    expect(moveStarterExercises(db, USER)).toEqual({ workoutExercises: 0, routineExercises: 0, restTimes: 0 });
    expect(readOutbox(db)).toEqual(queued);
  });

  test('Given pull-ups with and without extra weight, when they are moved, then the weighted ones go to Pull Up (Weighted) and keep the weight', () => {
    const pullUp = starterId('Pull Up');
    const plain = log(USER, [[pullUp, { reps: 8 }, { weightKg: 0, reps: 7 }]]);
    const weighted = log(USER, [[pullUp, { reps: 8 }, { weightKg: 10, reps: 5 }]]);
    setExerciseRest(deps, USER, pullUp, 90);
    seedExerciseLibrary(db, FULL);

    moveStarterExercises(db, USER);

    expect(exerciseIds(plain)).toEqual([fullId('Pull Up')]);
    expect(exerciseIds(weighted)).toEqual([fullId('Pull Up (Weighted)')]);
    expect(getWorkoutView(db, weighted)!.exercises[0]!.sets.map((s) => s.weightKg)).toEqual([null, 10]);
    expect(db.select().from(exerciseRest).all().map((r) => r.exerciseId).sort()).toEqual(
      [fullId('Pull Up'), fullId('Pull Up (Weighted)')].sort(),
    );
  });

  test('Given a pull-up moved before its weight was pulled, when the weight arrives, then it goes on to Pull Up (Weighted)', () => {
    const id = log(USER, [[starterId('Pull Up'), { reps: 5 }]]);
    seedExerciseLibrary(db, FULL);
    moveStarterExercises(db, USER);
    expect(exerciseIds(id)).toEqual([fullId('Pull Up')]);

    db.update(sets).set({ weightKg: 10 }).run();
    moveStarterExercises(db, USER);

    expect(exerciseIds(id)).toEqual([fullId('Pull Up (Weighted)')]);
    expect(moveStarterExercises(db, USER).workoutExercises).toBe(0);
  });

  test('Given a rest time already chosen for the Hevy exercise, when moving, then that one is kept', () => {
    const [from, to] = [starterId('Squat (Barbell)'), fullId('Squat (Barbell)')];
    seedExerciseLibrary(db, FULL);
    setExerciseRest(deps, USER, from, 60);
    setExerciseRest(deps, USER, to, 180);

    moveStarterExercises(db, USER);

    expect(db.select().from(exerciseRest).all()).toMatchObject([{ exerciseId: to, restSec: 180 }]);
  });

  test('Given another account on the phone, when moving for the signed-in user, then the other account is left alone', () => {
    const squat = starterId('Squat (Barbell)');
    const other = log(OTHER_USER, [[squat, { weightKg: 60, reps: 5 }]]);
    seedExerciseLibrary(db, FULL);

    moveStarterExercises(db, USER);

    expect(exerciseIds(other)).toEqual([squat]);
  });

  test('Given an active workout on a starter pull-up, when moving, then it keeps its fields and rest time until it is finished', () => {
    const pullUp = starterId('Pull Up');
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [pullUp]);
    setExerciseRest(deps, USER, pullUp, 90);
    seedExerciseLibrary(db, FULL);

    moveStarterExercises(db, USER);
    expect(getWorkoutView(db, id)!.exercises[0]).toMatchObject({ exerciseId: pullUp, type: 'bodyweight_weighted' });
    expect(db.select().from(exerciseRest).all()).toMatchObject([{ exerciseId: pullUp, restSec: 90 }]);

    updateSet(deps, addSet(deps, getWorkoutView(db, id)!.exercises[0]!.id), { weightKg: 10, reps: 5 }, true);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
    moveStarterExercises(db, USER);
    expect(exerciseIds(id)).toEqual([fullId('Pull Up (Weighted)')]);
    expect(db.select().from(exerciseRest).all().map((r) => r.exerciseId)).not.toContain(pullUp);
  });

  describe('synced through the app hook', () => {
    const newCloud = () => createFakeCloud({ foreignKeys: true, serverUpdatedAt: true, cascade: true, tombstones: true });
    type Cloud = ReturnType<typeof newCloud>;

    /** One app start as in `TabsLayout`: move, then push, pull and move again. */
    async function startApp(phone: AppDb, cloud: Cloud) {
      const remote = cloud.remoteFor(USER);
      const afterPull = jest.fn((userId: string) => tryMoveStarterExercises(phone, userId));
      const hook = await renderHook(() => {
        useMoveStarterExercises(phone, USER, OFFLINE_USER);
        useOutboxSync(phone, remote, USER, afterPull);
      });
      await waitFor(() => expect(afterPull).toHaveBeenCalled());
      await hook.unmount();
      expect(readOutbox(phone)).toEqual([]);
    }

    /** A second phone that has pulled everything so far. */
    async function secondPhone(cloud: Cloud): Promise<AppDb> {
      const phone = await createTestDb();
      seedExerciseLibrary(phone, STARTER);
      await pullOwnData(phone, cloud.remoteFor(USER), USER);
      return phone;
    }

    /** Edits a saved workout's note, as «Rediger økt» does: the row and its outbox entry. */
    function editNote(phone: AppDb, workoutId: string) {
      const row = phone.select().from(workoutExercises).where(eq(workoutExercises.workoutId, workoutId)).get()!;
      clock = new Date(clock.getTime() + 60_000);
      phone.transaction((tx) =>
        writeAndQueue(tx, { ...deps, db: phone } as RepositoryDeps, 'workouts.workout_exercises', { ...row, notes: 'Smalt grep', updatedAt: clock }),
      );
    }

    const serverExercises = (cloud: Cloud) => [...cloud.table('workouts.workout_exercises').values()];

    test('Given a workout already on the server, when the app starts and pulls everything again, then the phone shows the new exercise and the server row is untouched', async () => {
      const cloud = newCloud();
      const workoutId = log(USER, [[starterId('Bench Press (Barbell)'), { weightKg: 100, reps: 5 }]]);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);
      const before = structuredClone(serverExercises(cloud));
      seedExerciseLibrary(db, FULL);

      await startApp(db, cloud);
      await pullOwnData(db, cloud.remoteFor(USER), USER, { full: true });
      moveStarterExercises(db, USER);

      expect(serverExercises(cloud)).toEqual(before);
      expect(exerciseIds(workoutId)).toEqual([fullId('Bench Press (Barbell)')]);
    });

    test('Given a moved workout, when I edit it, then the server gets the new exercise with the edit', async () => {
      const cloud = newCloud();
      const workoutId = log(USER, [[starterId('Bench Press (Barbell)'), { weightKg: 100, reps: 5 }]]);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);
      seedExerciseLibrary(db, FULL);
      await startApp(db, cloud);

      editNote(db, workoutId);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);

      expect(serverExercises(cloud)).toMatchObject([{ exercise_id: fullId('Bench Press (Barbell)'), notes: 'Smalt grep' }]);
    });

    test('Given a phone that moved its rows and closed, when another phone edits and deletes before it opens again, then the edit and the deletion stand', async () => {
      const cloud = newCloud();
      const edited = log(USER, [[starterId('Bench Press (Barbell)'), { weightKg: 100, reps: 5 }]]);
      const deleted = log(USER, [[starterId('Squat (Barbell)'), { weightKg: 120, reps: 5 }]]);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);
      const closed = await secondPhone(cloud);
      seedExerciseLibrary(closed, FULL);
      await startApp(closed, cloud);

      editNote(db, edited);
      deleteWorkout(deps, USER, deleted);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);
      await startApp(closed, cloud);

      expect([...cloud.table('workouts.workouts').keys()]).toEqual([edited]);
      expect(serverExercises(cloud)).toMatchObject([{ notes: 'Smalt grep' }]);
      expect(getWorkoutView(closed, deleted)).toBeNull();
      expect(getWorkoutView(closed, edited)!.exercises).toMatchObject([
        { exerciseId: fullId('Bench Press (Barbell)'), notes: 'Smalt grep' },
      ]);
    });

    test('Given another phone edited the note, when a phone that is behind starts, then the note survives the move', async () => {
      const cloud = newCloud();
      const workoutId = log(USER, [[starterId('Bench Press (Barbell)'), { weightKg: 100, reps: 5 }]]);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);
      const behind = await secondPhone(cloud);
      clock = new Date('2026-12-05T17:00:00.000Z');
      editNote(db, workoutId);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);

      seedExerciseLibrary(behind, FULL);
      clock = new Date('2026-12-21T17:00:00.000Z');
      await startApp(behind, cloud);

      expect(serverExercises(cloud)).toMatchObject([{ notes: 'Smalt grep' }]);
      expect(getWorkoutView(behind, workoutId)!.exercises).toMatchObject([
        { exerciseId: fullId('Bench Press (Barbell)'), notes: 'Smalt grep' },
      ]);
    });

    test('Given another phone deleted the workout, when a phone that is behind starts, then the workout stays deleted', async () => {
      const cloud = newCloud();
      const workoutId = log(USER, [[starterId('Bench Press (Barbell)'), { weightKg: 100, reps: 5 }]]);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);
      const behind = await secondPhone(cloud);
      deleteWorkout(deps, USER, workoutId);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);

      seedExerciseLibrary(behind, FULL);
      await startApp(behind, cloud);

      expect(cloud.table('workouts.workouts').size).toBe(0);
      expect(getWorkoutView(behind, workoutId)).toBeNull();
    });

    test('Given a new phone and rows on starter exercises on the server, when it starts, then they are pulled and moved in the same start', async () => {
      const cloud = newCloud();
      const workoutId = log(USER, [[starterId('Push Up'), { reps: 10 }]]);
      await pushOutbox(db, cloud.remoteFor(USER), undefined, USER);

      db = await createTestDb();
      seedExerciseLibrary(db, STARTER);
      seedExerciseLibrary(db, FULL);
      await startApp(db, cloud);

      expect(exerciseIds(workoutId)).toEqual([fullId('Push Up')]);
    });
  });

  test('Given the same workout saved offline and on the account, when the app starts, then both are moved before adoption compares them', async () => {
    const crunch = starterId('Crunch');
    const offline = log(OFFLINE_USER, [[crunch, { reps: 20 }]]);
    const account = log(USER, [[crunch, { reps: 20 }]]);
    seedExerciseLibrary(db, FULL);

    await renderHook(() => useMoveStarterExercises(db, USER, OFFLINE_USER));

    // Adoption compares exercise ids, so both copies must name the same exercise when it runs.
    expect([exerciseIds(offline), exerciseIds(account)]).toEqual([[fullId('Crunch')], [fullId('Crunch')]]);
    adoptLocalUser(db, OFFLINE_USER, USER);
    expect(getWorkoutView(db, offline)!.userId).toBe(USER);
  });

  test('Given a Hevy file that names a replaced exercise, when it is planned, then it uses the Hevy exercise', () => {
    seedExerciseLibrary(db, FULL);
    db.insert(exercises)
      .values({ id: OTHER_USER, name: 'Min øvelse', type: 'weight_reps', isCustom: true, ownerId: USER })
      .run();
    const names = ['Bench Press (Barbell)', 'Triceps Pushdown (Cable)', 'Min øvelse'];
    const startedAt = new Date('2026-11-01T17:00:00.000Z');
    const set = { setKind: 'normal' as const, weightKg: 50, reps: 5, durationS: null, distanceM: null };
    const plan = planHevyImport(db, USER, {
      workouts: [
        {
          title: 'A',
          sourceStart: '1 Nov 2026, 17:00',
          startedAt,
          endedAt: new Date('2026-11-01T18:00:00.000Z'),
          notes: null,
          exercises: names.map((title) => ({ title, notes: null, sets: [set] })),
        },
      ],
      skipped: [],
    } as unknown as Parameters<typeof planHevyImport>[2]);

    expect(plan.workouts[0]!.exercises.map((e) => e.exerciseId)).toEqual([
      fullId('Bench Press (Barbell)'),
      fullId('Triceps Pushdown'),
      OTHER_USER,
    ]);
  });
});
