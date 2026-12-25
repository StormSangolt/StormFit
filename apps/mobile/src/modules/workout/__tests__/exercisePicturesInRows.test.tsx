import { configure, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import {
  addExercisesToWorkout,
  getExerciseInfos,
  getWorkoutView,
  WorkoutHistoryCard,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

// The pictures are decorative and hidden from screen readers on purpose; queries must still see them.
configure({ defaultIncludeHiddenElements: true });

const USER = '00000000-0000-4000-8000-000000000001';
const ROW = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

async function workoutWithRow() {
  const db = await createTestDb();
  let n = 0;
  const deps = { db, now: () => T0, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
  db.insert(exercises)
    .values({
      id: ROW,
      name: 'Seated Row (Machine)',
      type: 'weight_reps',
      primaryMuscles: ['lats'],
      secondaryMuscles: ['biceps'],
      equipment: 'machine',
    })
    .run();
  const id = startEmptyWorkout(deps, USER);
  addExercisesToWorkout(deps, USER, id, [ROW]);
  return { db, view: getWorkoutView(db, id)! };
}

describe('exercise pictures in rows', () => {
  it('Given an exercise with muscles and equipment, when a workout is read, then each exercise carries what its picture needs', async () => {
    const { view } = await workoutWithRow();

    expect(view.exercises[0]!.artwork).toEqual({
      hevyTemplateId: null,
      primaryMuscles: ['lats'],
      secondaryMuscles: ['biceps'],
      equipment: 'machine',
    });
  });

  it('Given an exercise picked in the editor, when its info is read, then it carries the same picture data', async () => {
    const { db } = await workoutWithRow();

    expect(getExerciseInfos(db, [ROW])[0]!.artwork.primaryMuscles).toEqual(['lats']);
  });

  it('Given a saved workout, when the history card shows its exercises, then each line has a picture', async () => {
    const { view } = await workoutWithRow();

    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutHistoryCard workout={view} onDelete={jest.fn()} />
      </I18nextProvider>,
    );

    expect(screen.getAllByTestId('exercise-artwork')).toHaveLength(1);
  });
});
