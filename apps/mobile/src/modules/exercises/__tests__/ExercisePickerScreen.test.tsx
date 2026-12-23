import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises, workoutExercises, workouts } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ExercisePickerScreen } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const wrap = (ui: React.ReactElement) => <I18nextProvider i18n={i18n}>{ui}</I18nextProvider>;

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_USER_ID = '11111111-1111-4111-8111-111111111112';
const BENCH_ID = '00000000-0000-4000-8000-000000000001';
const DEADLIFT_ID = '00000000-0000-4000-8000-000000000002';
const SQUAT_ID = '00000000-0000-4000-8000-000000000003';
const T1 = new Date('2026-12-01T18:00:00.000Z');
const T2 = new Date('2026-12-05T18:00:00.000Z');

describe('169 ExercisePickerScreen recent exercises', () => {
  let db: AppDb;

  beforeEach(async () => {
    db = await createTestDb();
    db.insert(exercises)
      .values([
        {
          id: BENCH_ID,
          hevyTemplateId: '79D0BB3A',
          name: 'Bench Press (Barbell)',
          type: 'weight_reps',
          primaryMuscles: ['chest'],
          secondaryMuscles: ['triceps'],
          equipment: 'barbell',
          isCustom: false,
          ownerId: null,
        },
        {
          id: DEADLIFT_ID,
          hevyTemplateId: 'C6272009',
          name: 'Deadlift (Barbell)',
          type: 'weight_reps',
          primaryMuscles: ['glutes'],
          secondaryMuscles: ['hamstrings'],
          equipment: 'barbell',
          isCustom: false,
          ownerId: null,
        },
        {
          id: SQUAT_ID,
          hevyTemplateId: 'D04AC939',
          name: 'Squat (Barbell)',
          type: 'weight_reps',
          primaryMuscles: ['quadriceps'],
          secondaryMuscles: ['glutes'],
          equipment: 'barbell',
          isCustom: false,
          ownerId: null,
        },
      ])
      .run();

    db.insert(workouts)
      .values([
        { id: 'w-1', userId: USER_ID, title: 'Legs', startedAt: T1, endedAt: T2, updatedAt: T2 },
      ])
      .run();

    db.insert(workoutExercises)
      .values([{ id: 'we-1', workoutId: 'w-1', exerciseId: SQUAT_ID, position: 0, updatedAt: T2 }])
      .run();
  });

  it('Given completed workouts in local SQLite, when the picker opens with empty search and no filters, then "Nylig brukt" appears at the top above the alphabetical list', async () => {
    await render(wrap(<ExercisePickerScreen db={db} userId={USER_ID} onConfirm={jest.fn()} onCancel={jest.fn()} />));

    expect(screen.getByText('Nylig brukt')).toBeTruthy();
    expect(screen.getByText('Alle øvelser')).toBeTruthy();
    expect(screen.getAllByText('Squat (Barbell)')).toHaveLength(1);
    expect(screen.getAllByText('Bench Press (Barbell)')).toHaveLength(1);
  });

  it('Given completed workouts belong to another user, when the picker opens for the current user or without a userId, then the other user’s workouts are not shown as recent', async () => {
    await render(wrap(<ExercisePickerScreen db={db} userId={OTHER_USER_ID} onConfirm={jest.fn()} onCancel={jest.fn()} />));
    expect(screen.queryByText('Nylig brukt')).toBeNull();
    expect(screen.queryByText('Alle øvelser')).toBeNull();

    await screen.rerender(wrap(<ExercisePickerScreen db={db} onConfirm={jest.fn()} onCancel={jest.fn()} />));
    expect(screen.queryByText('Nylig brukt')).toBeNull();
  });

  it('Given the picker is open, when the user searches or filters by muscle/equipment, then normal results are shown without the recent section and without duplicates', async () => {
    await render(wrap(<ExercisePickerScreen db={db} userId={USER_ID} onConfirm={jest.fn()} onCancel={jest.fn()} />));

    await fireEvent.changeText(screen.getByPlaceholderText('Søk etter øvelse'), 'squat');
    expect(screen.queryByText('Nylig brukt')).toBeNull();
    expect(screen.queryByText('Alle øvelser')).toBeNull();
    expect(screen.getAllByText('Squat (Barbell)')).toHaveLength(1);
    expect(screen.queryByText('Bench Press (Barbell)')).toBeNull();

    // Clear search -> recent section returns; filter by muscle -> recent section hides again.
    await fireEvent.changeText(screen.getByPlaceholderText('Søk etter øvelse'), '');
    expect(screen.getByText('Nylig brukt')).toBeTruthy();

    await fireEvent.press(screen.getByText('Muskel'));
    await fireEvent.press(screen.getByTestId('option-quadriceps'));
    expect(screen.getByRole('button', { name: 'Muskel: Lår (forside)', selected: true })).toBeTruthy();
    expect(screen.queryByText('Nylig brukt')).toBeNull();
    expect(screen.getAllByText('Squat (Barbell)')).toHaveLength(1);
    expect(screen.queryByText('Bench Press (Barbell)')).toBeNull();

    // Clear muscle filter -> recent section returns; filter by equipment -> recent section hides again.
    await fireEvent.press(screen.getByRole('button', { name: 'Fjern filteret Lår (forside)' }));
    expect(screen.getByText('Nylig brukt')).toBeTruthy();

    await fireEvent.press(screen.getByText('Utstyr'));
    await fireEvent.press(screen.getByTestId('option-barbell'));
    expect(screen.queryByText('Nylig brukt')).toBeNull();
    expect(screen.getAllByText('Squat (Barbell)')).toHaveLength(1);
    expect(screen.getAllByText('Bench Press (Barbell)')).toHaveLength(1);
  });

  test('Given a workout containing Squat (#27), when opening the exercise picker, then Squat is badged «I økten» and cannot be selected (#146)', async () => {
    const onConfirm = jest.fn();
    await render(
      wrap(
        <ExercisePickerScreen
          db={db}
          alreadyInWorkoutIds={new Set([SQUAT_ID])}
          onConfirm={onConfirm}
          onCancel={jest.fn()}
        />,
      ),
    );

    // Exactly Squat is badged «I økten» (not Bench or Deadlift).
    expect(screen.getAllByText('I økten')).toHaveLength(1);

    // A tap on Squat selects nothing, so there is nothing to add.
    await fireEvent.press(screen.getByText('Squat (Barbell)'));
    expect(screen.queryByText('Legg til 1 øvelse')).toBeNull();
    expect(screen.getByTestId(`exercise-row-${SQUAT_ID}`).props.accessibilityState).toMatchObject({ disabled: true });
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Given the list, when I pick two exercises and open ⓘ on a third, then the order is kept and ⓘ picks nothing (#225)', async () => {
    const onConfirm = jest.fn();
    const onShowExercise = jest.fn();
    await render(
      wrap(
        <ExercisePickerScreen db={db} userId={USER_ID} onShowExercise={onShowExercise} onConfirm={onConfirm} onCancel={jest.fn()} />,
      ),
    );

    expect(screen.getByText('Lår (forside) · Stang')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`exercise-row-${SQUAT_ID}`));
    await fireEvent.press(screen.getByTestId(`exercise-row-${BENCH_ID}`));
    await fireEvent.press(screen.getByTestId(`exercise-info-${DEADLIFT_ID}`));
    expect(onShowExercise).toHaveBeenCalledWith(DEADLIFT_ID);

    await fireEvent.press(screen.getByText('Legg til 2 øvelser'));
    expect(onConfirm).toHaveBeenCalledWith([SQUAT_ID, BENCH_ID]);
  });

  it('Given the picker is open, when I look at the equipment filter, then «Kabel» is there, but not «Slynger» (#78, #225)', async () => {
    await render(wrap(<ExercisePickerScreen db={db} userId={USER_ID} onConfirm={jest.fn()} onCancel={jest.fn()} />));

    await fireEvent.press(screen.getByText('Utstyr'));
    expect(screen.getByText('Kabel')).toBeTruthy();
    expect(screen.queryByText('Slynger')).toBeNull();
  });
});
