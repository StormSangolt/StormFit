import { createInstance } from 'i18next';
import type { AlertButton } from 'react-native';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import {
  addExercisesToWorkout,
  askStartOverActive,
  getActiveWorkoutId,
  getWorkoutView,
  type RepositoryDeps,
  startEmptyWorkout,
  startWorkoutFromPlan,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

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

type Shown = { title: string; message?: string; buttons: AlertButton[] };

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
      alert: (title, message, buttons) => shown.push({ title, message, buttons }),
    });
    return result;
  }
  const tap = (text: string) => shown[0]!.buttons.find((b) => b.text === text)!.onPress!();

  it('Given an active workout, when I tap «Start tom økt», then I get «Avbryt», «Fortsett pågående økt» and «Start ny økt», and it says the active one is discarded', () => {
    tapStartEmpty();
    expect(shown[0]!.buttons.map((b) => b.text)).toEqual(['Avbryt', 'Fortsett pågående økt', 'Start ny økt']);
    expect(shown[0]!.message).toBe('Fortsett den, eller start en ny tom økt. «Start ny økt» forkaster den pågående økten og alle settene i den.');
    expect(getActiveWorkoutId(db, USER)).toBe(activeId);
  });

  it('Given the choice, when I tap «Start ny økt», then the active workout is discarded and an empty one starts', () => {
    tapStartEmpty();
    tap('Start ny økt');
    const newId = getActiveWorkoutId(db, USER);
    expect(newId).not.toBe(activeId);
    expect(getWorkoutView(db, activeId)).toBeNull();
    expect(getWorkoutView(db, newId!)).toMatchObject({ routineId: null, exercises: [] });
  });

  it('Given the choice, when I tap «Fortsett pågående økt», then the active workout opens unchanged', () => {
    tapStartEmpty();
    tap('Fortsett pågående økt');
    expect(onResume).toHaveBeenCalledTimes(1);
    expect(getActiveWorkoutId(db, USER)).toBe(activeId);
  });
});
