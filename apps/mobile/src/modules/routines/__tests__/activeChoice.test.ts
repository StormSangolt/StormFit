import { createInstance } from 'i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { type RepositoryDeps, saveRoutine, startRoutine } from '@/modules/routines';
import {
  addExercisesToWorkout,
  askStartOverActive,
  getActiveWorkoutId,
  getWorkoutView,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import type { ConfirmChoice, ConfirmOptions } from '@/lib/ui';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');

const i18n = createInstance();
void i18n.init({ resources, defaultNS, ns: Object.keys(resources.nb), lng: 'nb', initAsync: false, interpolation: { escapeValue: false } });
const t = i18n.getFixedT('nb', 'workout');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

type Shown = ConfirmOptions & { answer: (choice: ConfirmChoice) => void };

describe('1.13b choice when a workout is already active', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let shown: Shown[];
  let activeId: string;
  let routineId: string;
  const onResume = jest.fn();

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
    const saved = saveRoutine(deps, USER, { name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });
    if (!saved.ok) throw new Error(saved.code);
    routineId = saved.value;
    // An active workout with one logged set.
    activeId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, activeId, [SQUAT]);
    updateSet(deps, getWorkoutView(db, activeId)!.exercises[0]!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    shown = [];
    onResume.mockReset();
  });

  // What the app does when I start a routine: try, and ask if a workout is active.
  function tapStart() {
    const result = startRoutine(deps, USER, routineId);
    if (result.ok || result.code !== WORKOUT_ERRORS.activeExists.code) return result;
    askStartOverActive({
      routineName: 'Push',
      t,
      onResume,
      onStartNew: () => startRoutine(deps, USER, routineId, { discardActive: true }),
      ask: (options) => new Promise((answer) => shown.push({ ...options, answer })),
    });
    return result;
  }
  const tap = async (choice: ConfirmChoice) => {
    shown[0]!.answer(choice);
    await Promise.resolve();
  };

  it('Given an active workout, when I start a routine, then I get «Avbryt», «Fortsett pågående økt» and «Start ny økt»', () => {
    tapStart();
    expect(shown).toHaveLength(1);
    expect([shown[0]!.cancelLabel, shown[0]!.alternativeLabel, shown[0]!.confirmLabel]).toEqual([
      'Avbryt',
      'Fortsett pågående økt',
      'Start ny økt',
    ]);
  });

  it('Given the choice, when I tap «Avbryt», then I stay where I am and nothing changes', async () => {
    tapStart();
    await tap('cancel');
    expect(onResume).not.toHaveBeenCalled();
    expect(getActiveWorkoutId(db, USER)).toBe(activeId);
    expect(getWorkoutView(db, activeId)!.exercises[0]!.sets[0]!.completedAt).not.toBeNull();
  });

  it('Given the choice, when I tap «Fortsett pågående økt», then the active workout opens unchanged', async () => {
    tapStart();
    await tap('alternative');
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(getActiveWorkoutId(db, USER)).toBe(activeId);
    expect(shown).toHaveLength(1);
  });

  it('Given the choice, then it says plainly that «Start ny økt» discards the active workout', () => {
    tapStart();
    expect(shown[0]!.message).toContain('«Start ny økt» forkaster den pågående økten og alle settene i den');
    expect(shown[0]!.destructive).toBe(true);
  });

  it('Given the choice, when I tap «Start ny økt», then the active workout is discarded and the routine starts', async () => {
    tapStart();
    expect(getActiveWorkoutId(db, USER)).toBe(activeId);

    await tap('confirm');

    expect(shown).toHaveLength(1);
    const newId = getActiveWorkoutId(db, USER);
    expect(newId).not.toBe(activeId);
    expect(getWorkoutView(db, activeId)).toBeNull();
    expect(getWorkoutView(db, newId!)!.routineId).toBe(routineId);
    expect(getWorkoutView(db, newId!)!.exercises.map((e) => [e.exerciseId, e.sets.length])).toEqual([[BENCH, 3]]);
  });

  it('Given no active workout, when I start a routine, then no question is asked', async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
    const saved = saveRoutine(deps, USER, { name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });
    routineId = saved.ok ? saved.value : '';

    expect(tapStart().ok).toBe(true);
    expect(shown).toEqual([]);
  });
});
