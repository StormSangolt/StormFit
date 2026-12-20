import type { AppDb } from '@/db';
import { exercises, workoutExercises, workouts } from '@/db/schema';
import {
  buildExercisePickerSections,
  type ExerciseListItem,
  type ExerciseUsage,
  getRecentExerciseUsage,
  rankRecentExercises,
} from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';

const BENCH_ID = '00000000-0000-4000-8000-000000000001';
const DEADLIFT_ID = '00000000-0000-4000-8000-000000000002';
const PULLUP_ID = '00000000-0000-4000-8000-000000000003';
const SQUAT_ID = '00000000-0000-4000-8000-000000000004';
const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '11111111-1111-4111-8111-111111111112';

const BENCH: ExerciseListItem = {
  id: BENCH_ID,
  hevyTemplateId: '79D0BB3A',
  name: 'Bench Press (Barbell)',
  type: 'weight_reps',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['triceps'],
  equipment: 'barbell',
};
const DEADLIFT: ExerciseListItem = {
  id: DEADLIFT_ID,
  hevyTemplateId: 'C6272009',
  name: 'Deadlift (Barbell)',
  type: 'weight_reps',
  primaryMuscles: ['glutes'],
  secondaryMuscles: ['hamstrings', 'lower_back'],
  equipment: 'barbell',
};
const PULLUP: ExerciseListItem = {
  id: PULLUP_ID,
  hevyTemplateId: '1B2B1E7C',
  name: 'Pull Up',
  type: 'reps_only',
  primaryMuscles: ['lats'],
  secondaryMuscles: ['biceps'],
  equipment: null,
};
const SQUAT: ExerciseListItem = {
  id: SQUAT_ID,
  hevyTemplateId: 'D04AC939',
  name: 'Squat (Barbell)',
  type: 'weight_reps',
  primaryMuscles: ['quadriceps'],
  secondaryMuscles: ['glutes'],
  equipment: 'barbell',
};

const ALPHABETICAL: ExerciseListItem[] = [BENCH, DEADLIFT, PULLUP, SQUAT];

const DAY_1 = Date.parse('2026-12-01T18:00:00.000Z');
const DAY_2 = Date.parse('2026-12-05T18:00:00.000Z');
const DAY_3 = Date.parse('2026-12-10T18:00:00.000Z');

describe('169 recent exercises pure logic', () => {
  it('Given completed workout usage, when the picker has empty search and no active filters, then the most recently and frequently used exercises appear in a recent section above the remaining alphabetical list', () => {
    const usage: ExerciseUsage[] = [
      { exerciseId: SQUAT_ID, lastUsedAt: DAY_3, usageCount: 3 },
      { exerciseId: PULLUP_ID, lastUsedAt: DAY_3, usageCount: 1 },
      { exerciseId: DEADLIFT_ID, lastUsedAt: DAY_2, usageCount: 5 },
    ];

    const sections = buildExercisePickerSections(ALPHABETICAL, usage, { query: '   ', muscle: null, equipment: null });

    expect(sections).toEqual([
      { key: 'recent', showHeader: true, data: [SQUAT, PULLUP, DEADLIFT] },
      { key: 'all', showHeader: true, data: [BENCH] },
    ]);
  });

  it('Given a search query or muscle/equipment filter, when sections are built, then normal results are returned without the recent section and without duplicates', () => {
    const usage: ExerciseUsage[] = [
      { exerciseId: SQUAT_ID, lastUsedAt: DAY_3, usageCount: 2 },
      { exerciseId: BENCH_ID, lastUsedAt: DAY_2, usageCount: 1 },
    ];

    const byQuery = buildExercisePickerSections([BENCH, BENCH, SQUAT], usage, { query: 'barbell' });
    expect(byQuery).toEqual([{ key: 'all', showHeader: false, data: [BENCH, SQUAT] }]);

    const byMuscle = buildExercisePickerSections([BENCH], usage, { muscle: 'chest' });
    expect(byMuscle).toEqual([{ key: 'all', showHeader: false, data: [BENCH] }]);

    const byEquipment = buildExercisePickerSections([BENCH, DEADLIFT, SQUAT], usage, { equipment: 'barbell' });
    expect(byEquipment).toEqual([{ key: 'all', showHeader: false, data: [BENCH, DEADLIFT, SQUAT] }]);
  });

  it('Given duplicate usage entries and a cap, when ranking recent exercises, then usage is deduplicated, tie-broken by frequency then name, and capped', () => {
    const usage: ExerciseUsage[] = [
      { exerciseId: PULLUP_ID, lastUsedAt: DAY_1, usageCount: 1 },
      { exerciseId: PULLUP_ID, lastUsedAt: DAY_3, usageCount: 2 },
      { exerciseId: SQUAT_ID, lastUsedAt: DAY_3, usageCount: 3 },
      { exerciseId: BENCH_ID, lastUsedAt: DAY_3, usageCount: 3 },
      { exerciseId: 'unknown-id', lastUsedAt: DAY_3, usageCount: 10 },
    ];

    // Bench, Pull Up, and Squat all share DAY_3 and usageCount 3 -> sorted alphabetically, capped at 2.
    expect(rankRecentExercises(ALPHABETICAL, usage, 2).map((e) => e.id)).toEqual([BENCH_ID, PULLUP_ID]);
  });

  it('Given no completed workout usage, when sections are built with no filters, then only the flat alphabetical list is returned without section headers', () => {
    expect(buildExercisePickerSections(ALPHABETICAL, [], {})).toEqual([
      { key: 'all', showHeader: false, data: ALPHABETICAL },
    ]);
  });

  it('Given every library exercise is recent, when sections are built, then no empty "all" section is included', () => {
    const usage: ExerciseUsage[] = [
      { exerciseId: SQUAT_ID, lastUsedAt: DAY_3, usageCount: 1 },
      { exerciseId: BENCH_ID, lastUsedAt: DAY_2, usageCount: 1 },
    ];

    expect(buildExercisePickerSections([BENCH, SQUAT], usage, {})).toEqual([
      { key: 'recent', showHeader: true, data: [SQUAT, BENCH] },
    ]);
  });
});

describe('169 recent exercises offline SQLite query', () => {
  let db: AppDb;

  beforeEach(async () => {
    db = await createTestDb();
    db.insert(exercises)
      .values(
        ALPHABETICAL.map((e) => ({
          id: e.id,
          hevyTemplateId: e.hevyTemplateId,
          name: e.name,
          type: e.type,
          primaryMuscles: e.primaryMuscles,
          secondaryMuscles: e.secondaryMuscles,
          equipment: e.equipment,
          isCustom: false,
          ownerId: null,
        })),
      )
      .run();
  });

  it('Given completed and active workouts in local SQLite, when querying recent exercise usage offline, then only completed workouts are counted with latest endedAt and distinct workout count', () => {
    const w1 = '22222222-2222-4222-8222-222222222201';
    const w2 = '22222222-2222-4222-8222-222222222202';
    const active = '22222222-2222-4222-8222-222222222203';

    db.insert(workouts)
      .values([
        { id: w1, userId: USER_ID, title: 'W1', startedAt: new Date(DAY_1 - 3_600_000), endedAt: new Date(DAY_1), updatedAt: new Date(DAY_1) },
        { id: w2, userId: USER_ID, title: 'W2', startedAt: new Date(DAY_2 - 3_600_000), endedAt: new Date(DAY_2), updatedAt: new Date(DAY_2) },
        { id: active, userId: USER_ID, title: 'Active', startedAt: new Date(DAY_3), endedAt: null, updatedAt: new Date(DAY_3) },
      ])
      .run();

    db.insert(workoutExercises)
      .values([
        // Squat appears in both completed workouts (and twice in w1 to verify distinct workout counting).
        { id: 'we-1', workoutId: w1, exerciseId: SQUAT_ID, position: 0, updatedAt: new Date(DAY_1) },
        { id: 'we-2', workoutId: w1, exerciseId: SQUAT_ID, position: 1, updatedAt: new Date(DAY_1) },
        { id: 'we-3', workoutId: w2, exerciseId: SQUAT_ID, position: 0, updatedAt: new Date(DAY_2) },
        // Pull Up appears only in w2.
        { id: 'we-4', workoutId: w2, exerciseId: PULLUP_ID, position: 1, updatedAt: new Date(DAY_2) },
        // Deadlift appears only in the unfinished active workout -> must be excluded.
        { id: 'we-5', workoutId: active, exerciseId: DEADLIFT_ID, position: 0, updatedAt: new Date(DAY_3) },
      ])
      .run();

    const usage = getRecentExerciseUsage(db, USER_ID);
    expect(usage).toHaveLength(2);
    expect(usage).toEqual(
      expect.arrayContaining([
        { exerciseId: SQUAT_ID, lastUsedAt: DAY_2, usageCount: 2 },
        { exerciseId: PULLUP_ID, lastUsedAt: DAY_2, usageCount: 1 },
      ]),
    );

    const sections = buildExercisePickerSections(ALPHABETICAL, usage, {});
    expect(sections.map((s) => ({ key: s.key, ids: s.data.map((e) => e.id) }))).toEqual([
      { key: 'recent', ids: [SQUAT_ID, PULLUP_ID] },
      { key: 'all', ids: [BENCH_ID, DEADLIFT_ID] },
    ]);
  });

  it('Given completed workouts from multiple users in local SQLite, when querying recent exercises for one user, then only that user’s workouts are counted', () => {
    const ownWorkout = '22222222-2222-4222-8222-222222222211';
    const otherWorkout = '22222222-2222-4222-8222-222222222212';

    db.insert(workouts)
      .values([
        { id: ownWorkout, userId: USER_ID, title: 'Own', startedAt: new Date(DAY_1 - 3_600_000), endedAt: new Date(DAY_1), updatedAt: new Date(DAY_1) },
        { id: otherWorkout, userId: OTHER_USER_ID, title: 'Other', startedAt: new Date(DAY_3 - 3_600_000), endedAt: new Date(DAY_3), updatedAt: new Date(DAY_3) },
      ])
      .run();

    db.insert(workoutExercises)
      .values([
        { id: 'we-own', workoutId: ownWorkout, exerciseId: SQUAT_ID, position: 0, updatedAt: new Date(DAY_1) },
        { id: 'we-other', workoutId: otherWorkout, exerciseId: BENCH_ID, position: 0, updatedAt: new Date(DAY_3) },
      ])
      .run();

    expect(getRecentExerciseUsage(db, USER_ID)).toEqual([
      { exerciseId: SQUAT_ID, lastUsedAt: DAY_1, usageCount: 1 },
    ]);
    expect(getRecentExerciseUsage(db, '')).toEqual([]);
  });
});
