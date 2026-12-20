import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { seedExerciseLibrary, toLibraryExercise } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';
import { TEST_EXERCISES } from '@/test/exerciseFixture';

import { BUNDLED_EXERCISES } from '../bundledExercises';

const [BENCH, FRONT_SQUAT, JUMP_SQUAT] = [TEST_EXERCISES[0]!, TEST_EXERCISES[6]!, TEST_EXERCISES[7]!];
const LIBRARY = [BENCH, FRONT_SQUAT, JUMP_SQUAT];

describe('1.4 exercise library from Hevy', () => {
  let db: AppDb;

  beforeEach(async () => {
    db = await createTestDb();
  });

  it("Given a fresh install, when the app starts, then every Hevy exercise exists locally with Hevy's name and template id", () => {
    seedExerciseLibrary(db, LIBRARY);

    const bench = db.select().from(exercises).where(eq(exercises.hevyTemplateId, BENCH.id)).get();
    expect(bench).toMatchObject({
      id: BENCH.uuid,
      name: 'Bench Press (Barbell)',
      type: 'weight_reps',
      primaryMuscles: ['chest'],
      secondaryMuscles: ['triceps', 'shoulders'],
      equipment: 'barbell',
      isCustom: false,
    });
    expect(db.select().from(exercises).all()).toHaveLength(3);
  });

  it('Given a seeded library, when the app starts again, then no duplicates are created', () => {
    seedExerciseLibrary(db, LIBRARY);
    seedExerciseLibrary(db, LIBRARY);

    expect(db.select().from(exercises).all()).toHaveLength(3);
  });

  it('Given an updated Hevy list, when the app starts, then new exercises are added and existing ones keep their id', () => {
    seedExerciseLibrary(db, [BENCH, FRONT_SQUAT]);
    seedExerciseLibrary(db, LIBRARY);

    const ids = db.select({ id: exercises.id }).from(exercises).all().map((r) => r.id);
    expect(ids.sort()).toEqual(LIBRARY.map((t) => t.uuid).sort());
  });

  it('Given a corrected name with the same number of exercises, when the app starts, then the fix reaches the existing install (review finding)', () => {
    seedExerciseLibrary(db, LIBRARY);
    const fixed = [{ ...BENCH, title: 'Bench Press (Barbell) – fixed', type: 'reps_only' }, FRONT_SQUAT, JUMP_SQUAT];

    expect(seedExerciseLibrary(db, fixed).seeded).toBe(3);
    expect(db.select().from(exercises).where(eq(exercises.id, BENCH.uuid)).get()).toMatchObject({
      name: 'Bench Press (Barbell) – fixed',
      type: 'reps_only',
    });
    expect(db.select().from(exercises).all()).toHaveLength(3);
  });

  it('Given the same list again, when the app starts, then nothing is rewritten', () => {
    seedExerciseLibrary(db, LIBRARY);
    expect(seedExerciseLibrary(db, LIBRARY).seeded).toBe(0);
  });

  it('maps "none" equipment to null and skips types we do not know', () => {
    expect(toLibraryExercise(JUMP_SQUAT)?.equipment).toBeNull();
    expect(toLibraryExercise({ ...BENCH, type: 'something_new' })).toBeNull();
  });
});

describe('bundled exercise starter list', () => {
  it('has only types the app knows, and unique ids', () => {
    expect(BUNDLED_EXERCISES.length).toBeGreaterThan(0);
    expect(BUNDLED_EXERCISES.filter((t) => toLibraryExercise(t) === null).map((t) => `${t.title}: ${t.type}`)).toEqual([]);
    expect(new Set(BUNDLED_EXERCISES.map((t) => t.uuid)).size).toBe(BUNDLED_EXERCISES.length);
    expect(new Set(BUNDLED_EXERCISES.map((t) => t.id)).size).toBe(BUNDLED_EXERCISES.length);
  });

  it('seeds completely into a fresh database', async () => {
    const db = await createTestDb();
    seedExerciseLibrary(db, BUNDLED_EXERCISES);
    expect(db.select().from(exercises).all()).toHaveLength(BUNDLED_EXERCISES.length);
  });
});
