import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import {
  addExercisesToWorkout,
  addSet,
  type DeletedSet,
  deleteSet,
  getWorkoutView,
  type RepositoryDeps,
  restoreSet,
  SetRow,
  UndoBar,
  updateSet,
} from '@/modules/workout';
import { fail } from '@/lib/result';
import { createTestDb } from '@/test/createTestDb';
import { WORKOUT_ERRORS } from '@/modules/workout';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000001';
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

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

/** The accessibility action runs the same delete as a full swipe to the left. */
const swipeAway = (setId: string) =>
  fireEvent(screen.getByTestId(`set-number-${setId}`), 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });

describe('swiping a set away deletes it', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let workoutId: string;
  /** What the workout screen does with a swipe: delete, and offer «Angre» when the set was not empty. */
  let undo: DeletedSet | null;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
    workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [BENCH]);
    const exerciseId = getWorkoutView(db, workoutId)!.exercises[0]!.id;
    addSet(deps, exerciseId);
    addSet(deps, exerciseId);
    undo = null;
  });

  const sets = () => getWorkoutView(db, workoutId)!.exercises[0]!.sets;

  async function swipeSet(index: number) {
    const set = sets()[index]!;
    await render(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={index}
          set={set}
          fields={['weight', 'reps']}
          required={['reps']}
          previous={null}
          canDelete
          onChange={(values, completed) => updateSet(deps, set.id, values, completed)}
          onDelete={(undoable) => {
            const result = deleteSet(deps, set.id);
            undo = result.ok && undoable ? result.value : null;
          }}
        />
      </I18nextProvider>,
    );
    await swipeAway(set.id);
  }

  it('Given an exercise with three sets, when I tap swipe set 2 left, then set 2 is gone and the others are numbered 1–2', async () => {
    const [first, , third] = sets();
    await swipeSet(1);
    expect(sets().map((s) => [s.id, s.position])).toEqual([
      [first!.id, 0],
      [third!.id, 1],
    ]);
  });

  it('Given only one set may not be deleted, then the row cannot be swiped', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={0}
          set={sets()[0]!}
          fields={['weight', 'reps']}
          required={['reps']}
          previous={null}
          canDelete={false}
          onChange={jest.fn()}
          onDelete={jest.fn()}
        />
      </I18nextProvider>,
    );
    expect(screen.getByTestId(`set-swipe-${sets()[0]!.id}`).props.enabled).toBe(false);
  });

  it('Given a completely empty set, when I swipe it, then it just goes, with no «Angre»', async () => {
    await swipeSet(0);
    expect(sets()).toHaveLength(2);
    expect(undo).toBeNull();
  });

  it('Given 80 kg × 8 typed but not ticked, when I swipe it and then «Angre», then the set is back in its place with 80 × 8', async () => {
    const before = sets().map((s) => s.id);
    const second = sets()[1]!;
    updateSet(deps, second.id, { weightKg: 80, reps: 8 });

    await swipeSet(1);
    expect(sets()).toHaveLength(2);
    expect(undo).not.toBeNull();

    expect(restoreSet(deps, undo!).ok).toBe(true);
    expect(sets().map((s) => s.id)).toEqual(before);
    expect(sets()[1]).toMatchObject({ weightKg: 80, reps: 8, completedAt: null, position: 1 });
  });

  it('Given a ticked set, when I swipe it and then «Angre», then it is back, still ticked', async () => {
    updateSet(deps, sets()[0]!.id, { weightKg: 100, reps: 5 }, true);
    await swipeSet(0);
    expect(undo).not.toBeNull();
    restoreSet(deps, undo!);
    expect(sets()[0]).toMatchObject({ weightKg: 100, reps: 5, completedAt: T0, position: 0 });
    expect(sets()).toHaveLength(3);
  });

  it('Given 80 kg saved and 85 typed, when saving 85 fails and I swipe it, then the set is kept with 80 and nothing can be lost', async () => {
    const set = sets()[1]!;
    updateSet(deps, set.id, { weightKg: 80, reps: 8 });
    const saved = sets()[1]!;
    const onDelete = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <SetRow
          index={1}
          set={saved}
          fields={['weight', 'reps']}
          required={['reps']}
          previous={null}
          canDelete
          onChange={() => fail(WORKOUT_ERRORS.saveFailed)}
          onDelete={onDelete}
        />
      </I18nextProvider>,
    );
    // The weight field shows 80; I change it to 85 without leaving the field.
    const weight = screen.getByPlaceholderText('kg');
    expect(weight.props.value ?? weight.props.defaultValue).toBe('80');
    await fireEvent.changeText(weight, '85');

    await swipeAway(set.id);

    expect(onDelete).not.toHaveBeenCalled();
    expect(sets()).toHaveLength(3);
    expect(sets()[1]).toMatchObject({ weightKg: 80, reps: 8 });
    expect(screen.getByPlaceholderText('kg').props.value).toBe('85');
  });

});

describe('«Angre» bar', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('Given the «Angre» bar, when I tap «Angre», then it undoes; when I wait, then it goes away by itself', async () => {
    const onUndo = jest.fn();
    const onDismiss = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <UndoBar id="set-a" message="Sett 2 slettet" onUndo={onUndo} onDismiss={onDismiss} />
      </I18nextProvider>,
    );
    expect(screen.getByText('Sett 2 slettet')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Angre' }));
    expect(onUndo).toHaveBeenCalledTimes(1);

    await act(async () => jest.advanceTimersByTime(5000));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('Given I delete set 2 and then the new set 2, then the second deletion gets its own full time', async () => {
    // Real timers with a short time: 100 ms stands in for 5 s.
    jest.useRealTimers();
    const wait = (ms: number) => act(async () => new Promise((r) => setTimeout(r, ms)));
    const onDismiss = jest.fn();
    const bar = (id: string) => (
      <I18nextProvider i18n={i18n}>
        <UndoBar id={id} message="Sett 2 slettet" onUndo={jest.fn()} onDismiss={onDismiss} ms={100} />
      </I18nextProvider>
    );
    const view = await render(bar('set-a'));
    await wait(60);

    await view.rerender(bar('set-b'));
    await wait(60); // 120 ms after the first deletion, 60 ms after the second
    expect(onDismiss).not.toHaveBeenCalled();

    await wait(80);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
