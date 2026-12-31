import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { useState } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { exercises } from '@/db/schema';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { getRoutine, saveRoutine, startRoutine } from '@/modules/routines';
import {
  ActiveWorkoutScreen,
  createRestTimer,
  getRestSettings,
  getWorkoutView,
  moveExercise,
  moveItem,
  setExerciseRest,
  updateExerciseNotes,
  updateSet,
  type WorkoutExerciseView,
  type WorkoutView,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const NO_ARTWORK = { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null };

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

const exercise = (id: string, name: string, position: number): WorkoutExerciseView => ({
  id,
  exerciseId: `ex-${id}`,
  name,
  type: 'weight_reps',
  artwork: NO_ARTWORK,
  position,
  defaultRestSec: 90,
  notes: null,
  sets: [
    { id: `set-${id}`, position: 0, setKind: 'normal', weightKg: 80, reps: 8, durationS: null, distanceM: null, completedAt: null },
  ],
});

const WORKOUT: WorkoutView = {
  id: 'w1',
  userId: 'u1',
  title: null,
  notes: null,
  visibility: 'private',
  startedAt: new Date('2026-12-10T17:00:00.000Z'),
  endedAt: null,
  routineId: null,
  exercises: [exercise('a', 'Squat', 0), exercise('b', 'Bench', 1), exercise('c', 'Row', 2), exercise('d', 'Curl', 3)],
};

const onMove = jest.fn();

function Harness() {
  const [workout, setWorkout] = useState(WORKOUT);
  const restTimer = createRestTimer({
    now: () => new Date('2026-12-10T17:00:00.000Z'),
    alarm: { schedule: jest.fn(), cancel: jest.fn() },
  });
  return (
    <ActiveWorkoutScreen
      workout={workout}
      previousSets={new Map()}
      restTimer={restTimer}
      restByExercise={{}}
      onSetRest={() => ({ ok: true, value: undefined })}
      onAddExercises={jest.fn()}
      onReplaceExercise={jest.fn()}
      onMinimize={jest.fn()}
      onChangeSet={() => ({ ok: true, value: undefined })}
      onAddSet={jest.fn()}
      onDeleteSet={() => null}
      onRestoreSet={jest.fn()}
      onFinish={() => ({ ok: true, value: undefined })}
      onMoveExercise={(id, toIndex) => {
        onMove(id, toIndex);
        setWorkout((current) => ({
          ...current,
          exercises: moveItem(current.exercises, current.exercises.findIndex((e) => e.id === id), toIndex),
        }));
      }}
      onDiscard={jest.fn()}
    />
  );
}

async function renderScreen() {
  onMove.mockClear();
  await render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(memoryStore())}>
        <Harness />
      </PreferencesProvider>
    </I18nextProvider>,
  );
}

const press = (name: string) =>
  act(async () => {
    fireEvent.press(screen.getByRole('button', { name }));
  });

const order = () => screen.getAllByTestId(/^exercise-card-/).map((card) => card.props.testID.slice('exercise-card-'.length));

describe('«Opptatt» in the active workout (#171)', () => {
  test('Given exercise 2 is busy, when I tap «Opptatt», then exercise 2 and 3 swap places', async () => {
    await renderScreen();
    await press('Flere valg for Bench');
    await press('Opptatt');

    expect(onMove).toHaveBeenCalledWith('b', 2);
    expect(order()).toEqual(['a', 'c', 'b', 'd']);
    expect(screen.queryByTestId('exercise-menu')).toBeNull();
  });

  test('Given the next is busy too, when I tap there, then it swaps with the one after', async () => {
    await renderScreen();
    await press('Flere valg for Bench');
    await press('Opptatt');
    await press('Flere valg for Row');
    await press('Opptatt');

    expect(order()).toEqual(['a', 'b', 'c', 'd']);
    await press('Flere valg for Bench');
    await press('Opptatt');
    await press('Flere valg for Bench');
    await press('Opptatt');
    expect(order()).toEqual(['a', 'c', 'd', 'b']);
  });

  test('Given the last exercise, then the choice is not shown', async () => {
    await renderScreen();
    await press('Flere valg for Curl');

    expect(screen.queryByRole('button', { name: 'Opptatt' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Erstatt øvelsen' })).toBeTruthy();
  });

  test('Given I swapped, when I tap «Angre», then the old order is back', async () => {
    await renderScreen();
    await press('Flere valg for Bench');
    await press('Opptatt');
    await press('Angre');

    expect(order()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('moving an exercise with a screen reader (#378)', () => {
  const move = (name: string, actionName: string) =>
    act(async () => {
      fireEvent(screen.getByLabelText(name), 'accessibilityAction', { nativeEvent: { actionName } });
    });

  test('Given four exercises, when I use the move actions on a name, then the exercise moves one place', async () => {
    await renderScreen();
    await move('Bench', 'moveDown');
    expect(order()).toEqual(['a', 'c', 'b', 'd']);
    await move('Bench', 'moveUp');
    expect(order()).toEqual(['a', 'b', 'c', 'd']);
  });

  test('Given the first and last exercise, then neither offers a move out of the list', async () => {
    await renderScreen();
    const actions = (name: string) =>
      screen.getByLabelText(name).props.accessibilityActions.map((action: { name: string }) => action.name);
    expect(actions('Squat')).toEqual(['moveDown']);
    expect(actions('Curl')).toEqual(['moveUp']);
  });
});

describe('what follows an exercise moved by «Opptatt» (#171)', () => {
  test('Given a routine workout offline, when it swaps, then sets, note and rest follow and the routine is unchanged', async () => {
    const db = await createTestDb();
    let n = 0;
    const deps = {
      db,
      now: () => new Date('2026-12-10T17:00:00.000Z'),
      newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    };
    const USER = '00000000-0000-4000-8000-0000000000aa';
    const SQUAT = 'f0000000-0000-4000-8000-000000000001';
    const BENCH = 'f0000000-0000-4000-8000-000000000002';
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press', type: 'weight_reps' },
      ])
      .run();
    const saved = saveRoutine(deps, USER, {
      name: 'A',
      exercises: [
        { exerciseId: SQUAT, targetSets: 2 },
        { exerciseId: BENCH, targetSets: 1 },
      ],
    });
    if (!saved.ok) throw new Error(saved.code);
    const routine = getRoutine(db, USER, saved.value)!;
    const started = startRoutine(deps, USER, saved.value);
    if (!started.ok) throw new Error(started.code);
    const before = getWorkoutView(db, started.value)!;
    const squat = before.exercises[0]!;
    updateSet(deps, squat.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
    updateExerciseNotes(deps, USER, squat.id, 'Smalt grep');
    setExerciseRest(deps, USER, SQUAT, 120);

    expect(moveExercise(deps, USER, squat.id, 1).ok).toBe(true);

    const after = getWorkoutView(db, started.value)!;
    expect(after.exercises.map((e) => e.exerciseId)).toEqual([BENCH, SQUAT]);
    expect(after.exercises[1]!.notes).toBe('Smalt grep');
    expect(after.exercises[1]!.sets.map((s) => s.id)).toEqual(squat.sets.map((s) => s.id));
    expect(after.exercises[1]!.sets[0]!.completedAt).not.toBeNull();
    expect(getRestSettings(db, USER)[SQUAT]).toBe(120);
    expect(getRoutine(db, USER, saved.value)).toEqual(routine);
  });
});
