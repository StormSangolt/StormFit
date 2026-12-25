import { createInstance } from 'i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import {
  addExercisesToWorkout,
  askStartOverActive,
  getActiveWorkoutId,
  getWorkoutView,
  type RepositoryDeps,
  startWorkoutFromPlan,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import type { ConfirmChoice, ConfirmOptions } from '@/lib/ui';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const T0 = new Date('2026-12-10T17:00:00.000Z');
const EMPTY = { routineId: null, exercises: [] };

const i18n = createInstance();
void i18n.init({ resources, defaultNS, ns: Object.keys(resources.nb), lng: 'nb', initAsync: false, interpolation: { escapeValue: false } });
const t = i18n.getFixedT('nb', 'workout');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

type Shown = ConfirmOptions & { answer: (choice: ConfirmChoice) => void };

describe('start a new empty workout while one is active', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let activeId: string;
  let shown: Shown[];
  const onResume = jest.fn();

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
    activeId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, activeId, [SQUAT]);
    updateSet(deps, getWorkoutView(db, activeId)!.exercises[0]!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    shown = [];
    onResume.mockReset();
  });

  // What «Start tom økt» does: try, and ask if a workout is active.
  function tapStartEmpty() {
    const result = startWorkoutFromPlan(deps, USER, EMPTY);
    if (result.ok || result.code !== WORKOUT_ERRORS.activeExists.code) return result;
    askStartOverActive({
      t,
      onResume,
      onStartNew: () => startWorkoutFromPlan(deps, USER, EMPTY, { discardActive: true }),
      ask: (options) => new Promise((answer) => shown.push({ ...options, answer })),
    });
    return result;
  }
  const tap = async (choice: ConfirmChoice) => {
    shown[0]!.answer(choice);
    await Promise.resolve();
  };

  it('Given an active workout, when I tap «Start tom økt», then I get «Avbryt», «Fortsett pågående økt» and «Start ny økt», and it says the active one is discarded', () => {
    tapStartEmpty();
    expect([shown[0]!.cancelLabel, shown[0]!.alternativeLabel, shown[0]!.confirmLabel]).toEqual([
      'Avbryt',
      'Fortsett pågående økt',
      'Start ny økt',
    ]);
    expect(shown[0]!.message).toBe('Fortsett den, eller start en ny tom økt. «Start ny økt» forkaster den pågående økten og alle settene i den.');
    expect(getActiveWorkoutId(db, USER)).toBe(activeId);
  });

  it('Given the choice, when I tap «Start ny økt», then the active workout is discarded and an empty one starts', async () => {
    tapStartEmpty();
    await tap('confirm');
    const newId = getActiveWorkoutId(db, USER);
    expect(newId).not.toBe(activeId);
    expect(getWorkoutView(db, activeId)).toBeNull();
    expect(getWorkoutView(db, newId!)).toMatchObject({ routineId: null, exercises: [] });
  });

  it('Given the choice, when I tap «Fortsett pågående økt», then the active workout opens unchanged', async () => {
    tapStartEmpty();
    await tap('alternative');
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(getActiveWorkoutId(db, USER)).toBe(activeId);
  });
});
