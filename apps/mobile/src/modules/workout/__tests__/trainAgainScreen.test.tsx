import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import {
  addExercisesToWorkout,
  finishWorkout,
  getWorkoutView,
  updateSet,
  WorkoutDetailScreen,
  type WorkoutView,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

async function savedWorkout(): Promise<WorkoutView> {
  const db = await createTestDb();
  const deps = { db, now: () => T0, newId: sequentialIds() };
  db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  const id = startEmptyWorkout(deps, USER);
  addExercisesToWorkout(deps, USER, id, [SQUAT]);
  updateSet(deps, getWorkoutView(db, id)!.exercises[0]!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
  finishWorkout(deps, USER, id);
  return getWorkoutView(db, id)!;
}

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

describe('training a saved workout again from the detail screen', () => {
  it('Given a saved workout, when I tap «Tren denne igjen», then it asks to start it again with that workout', async () => {
    const workout = await savedWorkout();
    const onRepeat = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutDetailScreen
          workout={workout}
          onBack={jest.fn()}
          onDelete={jest.fn()}
          onRepeat={onRepeat}
        />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Tren denne igjen' }));

    expect(onRepeat).toHaveBeenCalledWith(workout.id);
  });
});
