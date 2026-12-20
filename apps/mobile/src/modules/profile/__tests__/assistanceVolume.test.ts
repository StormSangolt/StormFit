import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { loadCalendarWorkouts, loadProfileOverview, summarizeCalendarMonth, summarizeCurrentWeek } from '@/modules/profile';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  startEmptyWorkout,
  summarizeWorkout,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = '00000000-0000-4000-8000-000000000101';
const ASSISTED_PULL_UP = '00000000-0000-4000-8000-000000000102';
const PULL_UP = '00000000-0000-4000-8000-000000000103';
const TODAY = new Date(2026, 11, 12, 12, 0, 0); // Sat 12 Dec 2026

jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/i18n', () => ({ LANGUAGE_CHOICES: ['system', 'nb', 'en'], setLanguage: jest.fn(), storedLanguageChoice: () => 'system' }));
jest.mock('expo-sqlite', () => ({
  ...jest.requireActual('expo-sqlite'),
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('Assistance weight is not volume (#293)', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = new Date(2026, 11, 10, 17, 0, 0);
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
        { id: ASSISTED_PULL_UP, name: 'Assisted Pull Up', type: 'bodyweight_assisted' },
        { id: PULL_UP, name: 'Pull Up', type: 'bodyweight_weighted' },
      ])
      .run();
  });

  function finishWithSets(exerciseId: string, log: (setId: string) => void): string {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [exerciseId]);
    const exId = getWorkoutView(db, id)!.exercises[0]!.id;
    log(addSet(deps, exId));
    clock = new Date(2026, 11, 10, 17, 45, 0);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
    return id;
  }

  test('Given a workout with an assisted set, when volume is computed for the workout summary, Profile and calendar, then the assistance weight is not counted', () => {
    clock = new Date(2026, 11, 10, 17, 0, 0);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH, ASSISTED_PULL_UP]);
    const [bench, assisted] = getWorkoutView(db, id)!.exercises;
    updateSet(deps, addSet(deps, bench!.id), { weightKg: 80, reps: 5 }, true); // 400 kg counts
    updateSet(deps, addSet(deps, assisted!.id), { weightKg: 30, reps: 8 }, true); // assistance: excluded
    clock = new Date(2026, 11, 10, 17, 45, 0);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);

    const view = getWorkoutView(db, id)!;
    expect(summarizeWorkout(view, view.endedAt!)).toMatchObject({ volumeKg: 400, workingSets: 2 });

    const overview = loadProfileOverview(db, USER, TODAY);
    expect(overview.week.totalVolumeKg).toBe(400);
    expect(overview.week.workingSets).toBe(2);
    expect(summarizeCurrentWeek([view], TODAY).totalVolumeKg).toBe(400);

    const loaded = loadCalendarWorkouts(db, USER);
    expect(loaded[0]!.volumeKg).toBe(400);
    expect(summarizeCalendarMonth(loaded, 2026, 11).totalVolumeKg).toBe(400);
  });

  test('Given a bodyweight set without extra weight, when volume is computed for the workout summary, Profile and calendar, then it is 0', () => {
    const id = finishWithSets(PULL_UP, (setId) => updateSet(deps, setId, { reps: 10 }, true));

    const view = getWorkoutView(db, id)!;
    expect(summarizeWorkout(view, view.endedAt!).volumeKg).toBe(0);
    expect(loadProfileOverview(db, USER, TODAY).week.totalVolumeKg).toBe(0);
    expect(summarizeCurrentWeek([view], TODAY).totalVolumeKg).toBe(0);
    const loaded = loadCalendarWorkouts(db, USER);
    expect(loaded[0]!.volumeKg).toBe(0);
    expect(summarizeCalendarMonth(loaded, 2026, 11).totalVolumeKg).toBe(0);
  });

  test('Given no workouts, when loading Profile, weekly summary and calendar, then volume is 0 and no errors', () => {
    expect(loadProfileOverview(db, USER, TODAY).week.totalVolumeKg).toBe(0);
    expect(summarizeCurrentWeek([], TODAY).totalVolumeKg).toBe(0);
    expect(loadCalendarWorkouts(db, USER)).toEqual([]);
    expect(summarizeCalendarMonth([], 2026, 11).totalVolumeKg).toBe(0);
  });
});
