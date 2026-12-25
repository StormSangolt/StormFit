import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises, exerciseTypes } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { MODAL_CLOSE_MS } from '@/lib/ui';
import { createCustomExercise, ExercisePickerScreen, searchExercises } from '@/modules/exercises';
import { COMMON_TYPES, EQUIPMENT_TILES, MORE_TYPES } from '../CreateExerciseForm';
import { EQUIPMENT_OPTIONS, MUSCLE_OPTIONS } from '../customExercise';
import { MUSCLE_SECTIONS } from '../MusclePickerPage';
import { pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import { loadMuscleCountsForRange } from '@/modules/stats';
import { addExercisesToWorkout, finishWorkout, getWorkoutView, updateSet } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { createFakeCloud } from '@/test/fakeCloud';
import { startEmptyWorkout } from '@/test/workouts';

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
    await fireEvent.press(screen.getByRole('button', { name: 'Ny øvelse' }));
    await fireEvent.press(screen.getByText('Opprett'));

    const [added] = getWorkoutView(db, started)!.exercises;
    expect(added).toMatchObject({ exerciseId: onConfirm.mock.calls[0]![0][0] });
    expect(searchExercises(db, { query: 'belt', userId: USER })).toMatchObject([
      { name: 'Belt Squat', type: 'weight_reps' },
    ]);
  });

  it('Given a search without hits, when I tap «Opprett «…»», then the form opens with the name filled in (#225)', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <ExercisePickerScreen db={db} userId={USER} createDeps={deps} onConfirm={jest.fn()} onCancel={jest.fn()} />
      </I18nextProvider>,
    );

    await fireEvent.changeText(screen.getByPlaceholderText('Søk etter øvelse'), ' Belt squat ');
    expect(screen.getByText('Fant ikke «Belt squat»')).toBeTruthy();
    await fireEvent.press(screen.getByText('Opprett «Belt squat»'));

    expect(screen.getByLabelText('Navn på øvelsen').props.value).toBe('Belt squat');
  });

  describe('leaving the form (#320)', () => {
    const openForm = async () => {
      await render(
        <I18nextProvider i18n={i18n}>
          <ExercisePickerScreen db={db} userId={USER} createDeps={deps} onConfirm={jest.fn()} onCancel={jest.fn()} />
        </I18nextProvider>,
      );
      await fireEvent.press(screen.getByRole('button', { name: 'Ny øvelse' }));
    };
    const nameField = () => screen.queryByPlaceholderText('Navn på øvelsen');
    const androidBack = () => fireEvent(screen.getByTestId('create-exercise-modal'), 'requestClose');

    it('Given nothing filled in, when I press back, then the form closes without asking', async () => {
      await openForm();
      await androidBack();
      expect(nameField()).toBeNull();
    });

    it('Given a name, when I press back, then I am asked, and the name is kept if I go on editing', async () => {
      await openForm();
      await fireEvent.changeText(nameField()!, 'Belt Squat');
      await androidBack();
      expect(screen.getByText('Forkaste øvelsen?')).toBeOnTheScreen();

      await fireEvent.press(screen.getByText('Fortsett å redigere'));
      expect(nameField()!.props.value).toBe('Belt Squat');
    });

    it('Given a name, when I tap «Avbryt» and «Forkast», then the form closes and nothing is saved', async () => {
      await openForm();
      await fireEvent.changeText(nameField()!, 'Belt Squat');
      await fireEvent.press(screen.getAllByText('Avbryt').at(-1)!);
      jest.useFakeTimers();
      await fireEvent.press(screen.getByText('Forkast'));

      // The dialog goes first: iOS leaves an empty page when both close at once.
      expect(screen.queryByText('Forkaste øvelsen?')).toBeNull();
      expect(nameField()).not.toBeNull();
      // A quick tap on «Opprett» meanwhile must not save what was thrown away.
      await fireEvent.press(screen.getByText('Opprett'));
      await act(async () => void jest.advanceTimersByTime(MODAL_CLOSE_MS));
      jest.useRealTimers();
      expect(nameField()).toBeNull();
      expect(names(db)).not.toContain('Belt Squat');
    });
  });

  it('Given a filter hides every hit, when I clear the filters, then the exercise is shown instead of creating it again (#225)', async () => {
    createCustomExercise(deps, USER, { name: 'Belt Squat', type: 'weight_reps', primaryMuscle: 'quadriceps' });
    await render(
      <I18nextProvider i18n={i18n}>
        <ExercisePickerScreen db={db} userId={USER} createDeps={deps} onConfirm={jest.fn()} onCancel={jest.fn()} />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByText('Muskel'));
    await fireEvent.press(screen.getByTestId('option-chest'));
    await fireEvent.changeText(screen.getByPlaceholderText('Søk etter øvelse'), 'belt');
    expect(screen.queryByText('Belt Squat')).toBeNull();
    await fireEvent.press(screen.getByText('Fjern filtrene'));

    expect(screen.getByText('Belt Squat')).toBeTruthy();
  });

  it('Given the form, when I choose equipment, what to log, a main muscle and secondary muscles, then all of it is saved (#225)', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <ExercisePickerScreen db={db} userId={USER} createDeps={deps} onConfirm={jest.fn()} onCancel={jest.fn()} />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ny øvelse' }));
    await fireEvent.changeText(screen.getByLabelText('Navn på øvelsen'), 'Belt Squat');

    await fireEvent.press(screen.getByText('Vektskive'));
    // The rarer types are behind the last tile, which then shows the choice.
    await fireEvent.press(screen.getByText('Annet'));
    await fireEvent.press(screen.getByText('Kg og distanse'));
    expect(screen.queryByText('Annet')).toBeNull();
    expect(screen.getByText('Kg og distanse')).toBeTruthy();

    // Secondary first, then the same muscle as main muscle: it is moved, not counted twice.
    await fireEvent.press(screen.getByTestId('create-secondary-muscles'));
    await fireEvent.press(screen.getByTestId('muscle-tab-legs'));
    for (const muscle of ['quadriceps', 'glutes', 'hamstrings']) {
      await fireEvent.press(screen.getByTestId(`muscle-${muscle}`));
    }
    await fireEvent.press(screen.getByText('Ferdig'));
    await fireEvent.press(screen.getByTestId('create-primary-muscle'));
    await fireEvent.press(screen.getByTestId('muscle-tab-legs'));
    await fireEvent.press(screen.getByTestId('muscle-quadriceps'));
    await fireEvent.press(screen.getByText('Ferdig'));
    expect(screen.getByText('Sete, Lår (bakside)')).toBeTruthy();
    await fireEvent.press(screen.getByText('Opprett'));

    expect(db.select().from(exercises).all()).toMatchObject([
      {
        name: 'Belt Squat',
        type: 'short_distance_weight',
        equipment: 'plate',
        primaryMuscles: ['quadriceps'],
        secondaryMuscles: ['glutes', 'hamstrings'],
      },
    ]);
  });

  it('Given the body map, when I press a muscle on it, then it is chosen, cannot be secondary too, and pressing it again removes it (#225)', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <ExercisePickerScreen db={db} userId={USER} createDeps={deps} onConfirm={jest.fn()} onCancel={jest.fn()} />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ny øvelse' }));
    await fireEvent.press(screen.getByTestId('create-primary-muscle'));
    // The names follow the map to the right body part.
    await fireEvent.press(screen.getByTestId('muscle-tab-legs'));
    expect(screen.queryByTestId('muscle-chest')).toBeNull();
    await fireEvent.press(screen.getByTestId('muscle-part-front-chest'));
    expect(screen.getByTestId('chosen-muscles')).toHaveTextContent('Bryst');
    expect(screen.getByTestId('muscle-chest').props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByText('Ferdig'));
    expect(screen.getByText('Bryst')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('create-secondary-muscles'));
    expect(screen.getByTestId('muscle-chest').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByText('Ferdig'));

    await fireEvent.press(screen.getByTestId('create-primary-muscle'));
    await fireEvent.press(screen.getByTestId('muscle-chest'));
    await fireEvent.press(screen.getByText('Ferdig'));
    expect(screen.queryByText('Bryst')).toBeNull();
  });

  it('Given five secondary muscles, when I press a sixth by name or on the map, then it is not added until I remove one (#225)', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <ExercisePickerScreen db={db} userId={USER} createDeps={deps} onConfirm={jest.fn()} onCancel={jest.fn()} />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Ny øvelse' }));
    await fireEvent.press(screen.getByTestId('create-secondary-muscles'));
    for (const muscle of ['chest', 'shoulders', 'neck', 'biceps']) await fireEvent.press(screen.getByTestId(`muscle-${muscle}`));
    expect(screen.getByText('4 av 5')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('muscle-triceps'));
    expect(screen.getByText('5 av 5 – fjern en for å velge en ny')).toBeTruthy();

    expect(screen.getByTestId('muscle-forearms').props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(screen.getByTestId('muscle-part-front-abs'));
    expect(screen.getByTestId('chosen-muscles')).toHaveTextContent('Bryst, Skuldre, Nakke, Biceps, Triceps');

    await fireEvent.press(screen.getByTestId('muscle-part-front-chest'));
    await fireEvent.press(screen.getByTestId('muscle-forearms'));
    expect(screen.getByTestId('chosen-muscles')).toHaveTextContent('Skuldre, Nakke, Biceps, Triceps, Underarmer');
  });

  it('Given the form, then every equipment, type and muscle can be chosen, but «Annet» only by choosing nothing (#225)', () => {
    const withoutOther = (keys: readonly string[]) => keys.filter((key) => key !== 'other').sort();
    expect([...EQUIPMENT_TILES].sort()).toEqual(withoutOther(EQUIPMENT_OPTIONS));
    expect([...COMMON_TYPES, ...MORE_TYPES].sort()).toEqual([...exerciseTypes].sort());
    expect(MUSCLE_SECTIONS.flatMap(({ muscles }): readonly string[] => muscles).sort()).toEqual(withoutOther(MUSCLE_OPTIONS));
  });

  it('Given my own exercise with secondary muscles, when I log a set, then stats count 1 for the main muscle and 0.5 for each secondary muscle (#225)', () => {
    const created = createCustomExercise(deps, USER, {
      name: 'Belt Squat',
      type: 'weight_reps',
      primaryMuscle: 'quadriceps',
      secondaryMuscles: ['glutes', 'hamstrings'],
    });
    if (!created.ok) throw new Error(created.code);
    const started = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, started, [created.value]);
    const [set] = getWorkoutView(db, started)!.exercises[0]!.sets;
    updateSet(deps, set!.id, { weightKg: 100, reps: 5 }, true);
    finishWorkout(deps, USER, started);

    const { counts } = loadMuscleCountsForRange(db, USER, { from: T0, to: T0 });

    expect(counts).toEqual({ quadriceps: 1, glutes: 0.5, hamstrings: 0.5 });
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
      secondaryMuscles: ['glutes', 'hamstrings'],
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
    expect(phone.select().from(exercises).all()).toMatchObject([{ secondaryMuscles: ['glutes', 'hamstrings'] }]);
    expect(getWorkoutView(phone, started)!.exercises.map((e) => e.exerciseId)).toEqual([created.value]);
  });
});
