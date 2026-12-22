import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { EQUIPMENT_OPTIONS, seedExerciseLibrary, toLibraryExercise } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';
import { TEST_EXERCISES } from '@/test/exerciseFixture';

import { BUNDLED_EXERCISES } from '../bundledExercises';
import { EQUIPMENT_OVERRIDES } from '../library';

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

describe('#138 equipment overrides for bodyweight exercises', () => {
  const BAR_HANG = {
    uuid: '20000000-0000-4000-8000-000000000001',
    id: 'test-bar-hang',
    title: 'Bar Hang',
    type: 'reps_only',
    primary_muscle_group: 'lats',
    secondary_muscle_groups: ['biceps'],
    equipment: 'machine',
  };
  const ASSISTED_BAR_HANG = { ...BAR_HANG, uuid: '20000000-0000-4000-8000-000000000002', id: 'test-bar-hang-assisted' };
  const OVERRIDES = { 'test-bar-hang': 'none', 'test-band-hang': 'resistance_band' };
  let db: AppDb;

  beforeEach(async () => {
    db = await createTestDb();
  });

  const equipmentOf = (id: string) =>
    db.select({ equipment: exercises.equipment }).from(exercises).where(eq(exercises.id, id)).get()?.equipment;

  it('Given an exercise Hevy tags as machine with a "none" override, when mapped, then it has no equipment (bodyweight)', () => {
    expect(toLibraryExercise(BAR_HANG, OVERRIDES)?.equipment).toBeNull();
  });

  it('Given an override to another equipment, when mapped, then that equipment is used', () => {
    expect(toLibraryExercise({ ...BAR_HANG, id: 'test-band-hang' }, OVERRIDES)?.equipment).toBe('resistance_band');
  });

  it('Given an exercise without an override (assisted variant), when mapped, then Hevy equipment is kept', () => {
    expect(toLibraryExercise(ASSISTED_BAR_HANG, OVERRIDES)?.equipment).toBe('machine');
  });

  it('Given an install seeded before the override, when the app starts with the override, then the equipment is corrected', () => {
    seedExerciseLibrary(db, [BAR_HANG, ASSISTED_BAR_HANG], {});
    expect(equipmentOf(BAR_HANG.uuid)).toBe('machine');

    expect(seedExerciseLibrary(db, [BAR_HANG, ASSISTED_BAR_HANG], OVERRIDES).seeded).toBe(2);

    expect(equipmentOf(BAR_HANG.uuid)).toBeNull();
    expect(equipmentOf(ASSISTED_BAR_HANG.uuid)).toBe('machine');
  });

  it('Given a cable exercise seeded as machine, when the app starts with the cable override, then it becomes cable (#78)', () => {
    const template = { ...BAR_HANG, id: 'test-rope-pushdown' };
    seedExerciseLibrary(db, [template], {});
    expect(equipmentOf(template.uuid)).toBe('machine');
    seedExerciseLibrary(db, [template], { 'test-rope-pushdown': 'cable' });
    expect(equipmentOf(template.uuid)).toBe('cable');
  });

  it('only overrides to equipment the app knows', () => {
    const known = new Set<string>(EQUIPMENT_OPTIONS);
    expect(Object.values(EQUIPMENT_OVERRIDES).filter((e) => !known.has(e))).toEqual([]);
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
