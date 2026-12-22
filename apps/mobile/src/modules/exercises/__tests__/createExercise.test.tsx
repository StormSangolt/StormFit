import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createCustomExercise, ExercisePickerScreen, searchExercises } from '@/modules/exercises';
import { pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import { addExercisesToWorkout, getWorkoutView, startEmptyWorkout } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { createFakeCloud } from '@/test/fakeCloud';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const USER = '00000000-0000-4000-8000-0000000000a1';
const OTHER = '00000000-0000-4000-8000-0000000000a2';
const T0 = new Date('2026-12-22T17:00:00.000Z');

function makeDeps(db: AppDb) {
  let n = 0;
  return { db, now: () => T0, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
}

const names = (db: AppDb, userId = USER) => searchExercises(db, { userId }).map((e) => e.name);

describe('#26 create an exercise from the picker', () => {
  let db: AppDb;
  let deps: ReturnType<typeof makeDeps>;

  beforeEach(async () => {
    db = await createTestDb();
    deps = makeDeps(db);
  });

  it('Given an exercise is missing from search, when I create it with a name and kg × reps, then it goes into the active workout and is found next time', async () => {
    const started = startEmptyWorkout(deps, USER);
    const onConfirm = jest.fn((ids: string[]) => addExercisesToWorkout(deps, USER, started, ids));
    await render(
      <I18nextProvider i18n={i18n}>
        <ExercisePickerScreen db={db} userId={USER} createDeps={deps} onConfirm={onConfirm} onCancel={jest.fn()} />
      </I18nextProvider>,
    );

    await fireEvent.changeText(screen.getByPlaceholderText('Søk etter øvelse'), 'Belt Squat');
    await fireEvent.press(screen.getByText('+ Opprett øvelse'));
    await fireEvent.press(screen.getByText('Opprett'));

    const [added] = getWorkoutView(db, started)!.exercises;
    expect(added).toMatchObject({ exerciseId: onConfirm.mock.calls[0]![0][0] });
    expect(searchExercises(db, { query: 'belt', userId: USER })).toMatchObject([
      { name: 'Belt Squat', type: 'weight_reps' },
    ]);
  });

  it('Given my own exercise with equipment, when I filter on that equipment, then it is shown', () => {
    createCustomExercise(deps, USER, { name: 'Low Fly', type: 'weight_reps', equipment: 'cable' });

    expect(searchExercises(db, { equipment: 'cable', userId: USER }).map((e) => e.name)).toEqual(['Low Fly']);
    expect(searchExercises(db, { equipment: 'machine', userId: USER })).toEqual([]);
  });

  it('Given another account’s exercise on the phone, when I search or create, then it is neither shown nor counted as a duplicate', () => {
    createCustomExercise(deps, OTHER, { name: 'Belt Squat', type: 'weight_reps' });

    expect(names(db)).toEqual([]);
    expect(createCustomExercise(deps, USER, { name: 'Belt Squat', type: 'weight_reps' }).ok).toBe(true);
    expect(createCustomExercise(deps, USER, { name: 'beltsquat', type: 'weight_reps' })).toEqual({
      ok: false,
      code: 'duplicate',
    });
  });

  it('Given a workout with my own exercise, when sync runs, then the exercise is sent before the workout and another phone gets both', async () => {
    const created = createCustomExercise(deps, USER, {
      name: 'Belt Squat',
      type: 'weight_reps',
      equipment: 'machine',
      primaryMuscle: 'quadriceps',
    });
    if (!created.ok) throw new Error(created.code);
    const started = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, started, [created.value]);
    const cloud = createFakeCloud();
    const upsert = jest.spyOn(cloud.remote, 'upsert');

    await pushOutbox(db, cloud.remote, () => T0, USER);

    expect(readOutbox(db)).toEqual([]);
    expect(upsert.mock.calls[0]![0]).toBe('workouts.exercises');

    const phone = await createTestDb();
    const pulled = await pullOwnData(phone, cloud.remote, USER);

    expect(pulled.ok).toBe(true);
    expect(phone.select().from(exercises).all()).toEqual(db.select().from(exercises).all());
    expect(getWorkoutView(phone, started)!.exercises.map((e) => e.exerciseId)).toEqual([created.value]);
  });
});
