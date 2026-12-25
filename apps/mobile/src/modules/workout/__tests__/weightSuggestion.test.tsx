import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { isSameMovement } from '@/modules/exercises';
import {
  ActiveWorkoutScreen,
  addExercisesToWorkout,
  createRestTimer,
  finishWorkout,
  getWeightSuggestions,
  getWorkoutView,
  replaceExercise,
  type RepositoryDeps,
  SetRow,
  updateSet,
  type WorkoutSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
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

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => {
      map.set(k, v);
    },
  };
}

const USER = '00000000-0000-4000-8000-000000000001';
const BARBELL = 'f0000000-0000-4000-8000-000000000002';
const DUMBBELL = 'f0000000-0000-4000-8000-000000000003';
const MACHINE = 'f0000000-0000-4000-8000-000000000004';
const FLY = 'f0000000-0000-4000-8000-000000000005';
const START = new Date('2026-12-13T10:00:00.000Z');

const exercise = (id: string, name: string) => ({
  id,
  name,
  type: 'weight_reps' as const,
  primaryMuscles: ['chest'],
});

describe('#80 which exercises are similar', () => {
  const bench = exercise(BARBELL, 'Bench Press (Barbell)');

  it('accepts the same movement with other equipment', () => {
    expect(isSameMovement(bench, exercise(DUMBBELL, 'Bench Press (Dumbbell)'))).toBe(true);
  });

  it('refuses another movement, muscle or type, and the exercise itself', () => {
    const dumbbell = exercise(DUMBBELL, 'Bench Press (Dumbbell)');
    expect(isSameMovement(bench, exercise(FLY, 'Chest Fly (Machine)'))).toBe(false);
    expect(isSameMovement(bench, exercise(DUMBBELL, 'Incline Bench Press (Dumbbell)'))).toBe(false);
    expect(isSameMovement(bench, { ...dumbbell, primaryMuscles: ['triceps'] })).toBe(false);
    expect(isSameMovement(bench, { ...dumbbell, type: 'bodyweight_assisted' })).toBe(false);
    expect(isSameMovement(bench, bench)).toBe(false);
  });
});

describe('#80 weight suggestion after replace', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    let n = 0;
    deps = { db, now: () => START, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    db.insert(exercises)
      .values([
        exercise(BARBELL, 'Bench Press (Barbell)'),
        exercise(DUMBBELL, 'Bench Press (Dumbbell)'),
        exercise(MACHINE, 'Bench Press (Machine)'),
        exercise(FLY, 'Chest Fly (Machine)'),
      ])
      .run();
  });

  const log = (exerciseId: string, weightKg: number) => {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [exerciseId]);
    updateSet(deps, getWorkoutView(db, id)!.exercises[0]!.sets[0]!.id, { weightKg, reps: 5 }, true);
    finishWorkout(deps, USER, id);
  };

  const start = (exerciseId: string) => {
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [exerciseId]);
    return { id, itemId: getWorkoutView(db, id)!.exercises[0]!.id };
  };

  it('Given a never logged dumbbell bench, when I replace barbell bench with it, then the barbell weight is suggested', () => {
    log(BARBELL, 80);
    const { id, itemId } = start(BARBELL);
    replaceExercise(deps, USER, itemId, DUMBBELL);
    expect(getWeightSuggestions(db, USER, id).get(itemId)).toEqual({
      fromName: 'Bench Press (Barbell)',
      weightsKg: [80],
    });
  });

  it('Given a second replace from a never logged exercise, then the logged one is still the source', () => {
    log(BARBELL, 80);
    const { id, itemId } = start(BARBELL);
    replaceExercise(deps, USER, itemId, DUMBBELL);
    replaceExercise(deps, USER, itemId, MACHINE);
    expect(getWeightSuggestions(db, USER, id).get(itemId)?.fromName).toBe('Bench Press (Barbell)');
  });

  it('Given the new exercise has its own history, then nothing is suggested', () => {
    log(BARBELL, 80);
    log(DUMBBELL, 30);
    const { id, itemId } = start(BARBELL);
    replaceExercise(deps, USER, itemId, DUMBBELL);
    expect(getWeightSuggestions(db, USER, id).size).toBe(0);
  });

  it('Given another movement, or an exercise added without replacing, then nothing is suggested', () => {
    log(BARBELL, 80);
    const { id, itemId } = start(BARBELL);
    replaceExercise(deps, USER, itemId, FLY);
    expect(getWeightSuggestions(db, USER, id).size).toBe(0);
    const added = start(DUMBBELL);
    expect(getWeightSuggestions(db, USER, added.id).size).toBe(0);
  });
});

describe('#80 the suggestion in the weight field', () => {
  const set: WorkoutSet = {
    id: 's1',
    position: 0,
    setKind: 'normal',
    weightKg: null,
    reps: null,
    durationS: null,
    distanceM: null,
    completedAt: null,
  };

  const renderRow = async () => {
    const onChange = jest.fn(() => ({ ok: true as const, value: undefined }));
    await render(
      <SetRow
        index={0}
        set={set}
        fields={['weight', 'reps']}
        required={['weight', 'reps']}
        previous={null}
        suggestedKg={80}
        onChange={onChange}
        canDelete={false}
        onDelete={jest.fn()}
      />,
    );
    return { onChange, input: screen.getByTestId('set-input-s1-weight') };
  };

  it('is a grey placeholder until the field is tapped, which uses it', async () => {
    const { onChange, input } = await renderRow();
    expect(input.props.placeholder).toBe('80');
    expect(input.props.value).toBe('');
    await fireEvent(input, 'press');
    await fireEvent(input, 'focus');
    expect(input.props.value).toBe('80');
    await fireEvent(input, 'endEditing');
    expect(onChange).toHaveBeenLastCalledWith({ weightKg: 80, reps: null }, undefined);
  });

  it('is replaced by the next keypad digit when the field was emptied and tapped again', async () => {
    const onKeypad = jest.fn();
    await render(
      <SetRow
        index={0}
        set={set}
        fields={['weight', 'reps']}
        required={['weight', 'reps']}
        previous={null}
        suggestedKg={60}
        onKeypad={onKeypad}
        onChange={() => ({ ok: true as const, value: undefined })}
        canDelete={false}
        onDelete={jest.fn()}
      />,
    );
    const input = screen.getByTestId('set-input-s1-weight');
    const keypad = () => onKeypad.mock.calls.filter((call) => call[1] !== null).at(-1)![1];
    await fireEvent(input, 'focus');
    await act(async () => keypad().onChange(''));
    await fireEvent(input, 'press');

    expect(keypad()).toMatchObject({ value: '60', fresh: true });
  });

  it('is not taken when focus arrives without a tap', async () => {
    const { onChange, input } = await renderRow();
    await fireEvent(input, 'focus');
    await fireEvent(input, 'endEditing');
    expect(input.props.value).toBe('');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('is overridden by typing', async () => {
    const { onChange, input } = await renderRow();
    await fireEvent(input, 'press');
    await fireEvent(input, 'focus');
    await fireEvent.changeText(input, '30');
    await fireEvent(input, 'endEditing');
    expect(onChange).toHaveBeenLastCalledWith({ weightKg: 30, reps: null }, undefined);
  });
});

describe('#80 the suggestion on the workout screen', () => {
  it('names the exercise the weight comes from', async () => {
    const db = await createTestDb();
    let n = 0;
    const deps = { db, now: () => START, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    db.insert(exercises).values([exercise(DUMBBELL, 'Bench Press (Dumbbell)')]).run();
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [DUMBBELL]);
    const workout = getWorkoutView(db, id)!;
    const timer = createRestTimer({ now: () => START, alarm: { schedule: async () => null, cancel: async () => undefined } });

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <ActiveWorkoutScreen
            workout={workout}
            previousSets={new Map()}
            weightSuggestions={new Map([[workout.exercises[0]!.id, { fromName: 'Bench Press (Barbell)', weightsKg: [80] }]])}
            restTimer={timer}
            restByExercise={{}}
            onSetRest={jest.fn(() => ok())}
            onChangeSet={jest.fn(() => ok())}
            onDeleteSet={jest.fn(() => null)}
            onRestoreSet={jest.fn(() => ok())}
            onAddSet={jest.fn()}
            onAddExercises={jest.fn()}
            onMoveExercise={jest.fn(() => ok())}
            onMinimize={jest.fn()}
            onFinish={jest.fn(() => ok())}
            onDiscard={jest.fn(() => ok())}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByText('fra Bench Press (Barbell)')).toBeTruthy();
    expect(screen.getByTestId(`set-input-${workout.exercises[0]!.sets[0]!.id}-weight`).props.placeholder).toBe('80');
  });
});
