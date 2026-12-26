import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { useState } from 'react';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Keyboard } from 'react-native';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import * as errorView from '@/lib/ErrorView';
import { PUSH_COOLDOWN_MS } from '@/lib/navigation';
import { fail, type Result } from '@/lib/result';
import { ConfirmDialogHost } from '@/lib/ui';
import {
  ActiveWorkoutScreen,
  addExercisesToWorkout,
  addSet,
  createRestTimer,
  deleteSet,
  finishWorkout,
  getActiveWorkoutId,
  getWorkoutView,
  type FinishDetails,
  type RepositoryDeps,
  restoreSet,
  updateExerciseNotes,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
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

type NotifyCall = [string];

// The first test pays for the cold start of the whole screen (module loading, database, i18n); on a
// slow CI runner that exceeded Jest's 5 s default (it passed locally in ~1 s). Later tests are fast.
jest.setTimeout(30_000);

/** The accessibility action on the set number runs the same delete as a full swipe. */
const swipeAway = (scope: { getAllByTestId: typeof screen.getAllByTestId }, label: string) => {
  const number = scope.getAllByTestId(/^set-number-/).find((n) => n.props.accessibilityActions?.[0]?.label === label);
  return fireEvent(number!, 'accessibilityAction', { nativeEvent: { actionName: 'delete' } });
};

describe('«Fullfør» on the workout screen', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let workoutId: string;
  let notify: jest.SpyInstance;
  let onDiscard: jest.Mock;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
    workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT]); // one empty set
    notify = jest.spyOn(errorView, 'notify').mockImplementation(() => undefined);
    onDiscard = jest.fn();
  });

  afterEach(() => notify.mockRestore());

  /** Fills and ticks the first `n` sets of the workout. */
  function tick(n: number) {
    const sets = getWorkoutView(db, workoutId)!.exercises[0]!.sets;
    for (const s of sets.slice(0, n)) updateSet(deps, s.id, { weightKg: 100, reps: 5 }, true);
  }

  function addEmptySets(n: number) {
    const view = getWorkoutView(db, workoutId)!;
    for (let i = 0; i < n; i++) addSet(deps, view.exercises[0]!.id);
  }

  /** The workout screen, reading the workout again after each write like the app does. */
  function Live({
    onFinish,
    onMinimize = jest.fn(),
    onSetSaved,
  }: {
    onFinish: (details?: FinishDetails) => Result<unknown>;
    onMinimize?: () => void;
    onSetSaved?: () => void;
  }) {
    const [workout, setWorkout] = useState(() => getWorkoutView(db, workoutId)!);
    const refresh = () => setWorkout(getWorkoutView(db, workoutId)!);
    const timer = createRestTimer({ now: () => T0, alarm: { schedule: async () => null, cancel: async () => undefined } });
    return (
      <>
        <ActiveWorkoutScreen
          workout={workout}
          previousSets={new Map()}
          restTimer={timer}
          restByExercise={{}}
          onSetRest={() => ({ ok: true, value: undefined })}
          onAddExercises={jest.fn()}
          onReplaceExercise={jest.fn()}
          onMinimize={onMinimize}
          onChangeSet={(setId, values, completed) => {
            onSetSaved?.();
            const result = updateSet(deps, setId, values, completed);
            refresh();
            return result;
          }}
          onChangeExerciseNotes={(weId, notes) => {
            const result = updateExerciseNotes(deps, USER, weId, notes);
            refresh();
            return result;
          }}
          onAddSet={jest.fn()}
          onDeleteSet={(setId) => {
            const result = deleteSet(deps, setId);
            refresh();
            return result.ok ? result.value : null;
          }}
          onRestoreSet={(deleted) => {
            restoreSet(deps, deleted);
            refresh();
          }}
          onFinish={onFinish}
          onDiscard={onDiscard}
          onMoveExercise={jest.fn()}
        />
        <ConfirmDialogHost />
      </>
    );
  }

  async function pressFinish(
    onFinish: (details?: FinishDetails) => Result<unknown> = (details) => finishWorkout(deps, USER, workoutId, details),
  ) {
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={onFinish} />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByText('Fullfør'));
  }

  const sheet = () => within(screen.getByTestId('incomplete-sets'));
  const summary = () => within(screen.getByTestId('finish-summary'));

  const titles = () => (notify.mock.calls as NotifyCall[]).map((c) => c[0]);
  const dialogTitle = () => screen.getByTestId('confirm-dialog-title').props.children;
  const dialogButtons = () => {
    const dialog = within(screen.getByTestId('confirm-dialog'));
    return [dialog.getByRole('button', { name: 'Avbryt' }), dialog.getByRole('button', { name: 'Forkast' })];
  };

  it('Given every set is done, when I tap «Fullfør» and then «Fullfør», then the workout is saved and I see «Økt lagret»', async () => {
    tick(1);
    await pressFinish();
    expect(getActiveWorkoutId(db, USER)).toBe(workoutId);
    await fireEvent.press(summary().getByText('Fullfør'));
    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(titles()).toEqual(['Økt lagret']);
  });

  it('Given 2 sets are not done, when I tap «Fullfør», then a sheet shows only those 2 sets, with «Fortsett økten» and «Fullfør økt»', async () => {
    tick(1);
    addEmptySets(2);
    await pressFinish();
    expect(notify).not.toHaveBeenCalled();
    expect(sheet().getByText('2 sett er ikke ferdige')).toBeTruthy();
    expect(sheet().getAllByText('✓')).toHaveLength(2);
    expect(sheet().getByText('Fortsett økten')).toBeTruthy();
    expect(sheet().getByText('Fullfør økt')).toBeTruthy();
  });

  it.each([
    ['Legg til øvelser', async () => void (await fireEvent.press(screen.getByText(/Legg til øvelse/)))],
    [
      'Erstatt øvelsen',
      async () => {
        await fireEvent.press(screen.getByRole('button', { name: 'Flere valg for Squat (Barbell)' }));
        await fireEvent.press(screen.getByRole('button', { name: 'Erstatt øvelsen' }));
      },
    ],
  ])('Given I just tapped «%s», when I tap «Fullfør» before the picker covers the screen, then no sheet opens on top of it; after that it opens as usual', async (_label, openPicker) => {
    tick(1);
    addEmptySets(1);
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={jest.fn()} />
      </I18nextProvider>,
    );
    const clock = jest.spyOn(Date, 'now').mockReturnValue(T0.getTime());
    try {
      await openPicker();
      clock.mockReturnValue(T0.getTime() + PUSH_COOLDOWN_MS - 1);
      await fireEvent.press(screen.getByText('Fullfør'));
      expect(screen.queryByTestId('incomplete-sets')).toBeNull();

      clock.mockReturnValue(T0.getTime() + PUSH_COOLDOWN_MS);
      await fireEvent.press(screen.getByText('Fullfør'));
      expect(screen.getByTestId('incomplete-sets')).toBeTruthy();
    } finally {
      clock.mockRestore();
    }
  });

  it('Given the sheet, when I tick the remaining set there and choose «Fullfør økt» then «Fullfør», then every set is saved', async () => {
    tick(1);
    addEmptySets(1);
    const open = getWorkoutView(db, workoutId)!.exercises[0]!.sets[1]!;
    updateSet(deps, open.id, { weightKg: 90, reps: 8 }); // typed, not ticked
    await pressFinish();
    await fireEvent.press(sheet().getByText('✓'));
    expect(sheet().getByText('Alle sett er ferdige')).toBeTruthy();
    await fireEvent.press(sheet().getByText('Fullfør økt'));
    await fireEvent.press(summary().getByText('Fullfør'));
    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets).toHaveLength(2);
    expect(titles().at(-1)).toBe('Økt lagret');
  });

  const BENCH = 'f0000000-0000-4000-8000-000000000002';
  function addBenchWithOneEmptySet() {
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
    addExercisesToWorkout(deps, USER, workoutId, [BENCH]);
  }

  it('Given the sheet, when I remove a set there, then it leaves the list but the workout keeps it until «Fullfør», and «Fortsett økten» brings it back', async () => {
    tick(1);
    addEmptySets(2);
    await pressFinish();
    await swipeAway(sheet(), 'Slett sett 3');
    expect(sheet().getByText('1 sett er ikke ferdig')).toBeTruthy();
    expect(sheet().queryByRole('button', { name: 'Angre' })).toBeNull();
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets).toHaveLength(3);

    await fireEvent.press(sheet().getByText('Fortsett økten'));
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets).toHaveLength(3);
    await fireEvent.press(screen.getByText('Fullfør'));
    expect(sheet().getByText('2 sett er ikke ferdige')).toBeTruthy();
  });

  it('Given an exercise whose only set is unfinished, when I delete that set in the sheet and finish, then the workout is saved without that exercise', async () => {
    tick(1);
    addBenchWithOneEmptySet();
    await pressFinish();
    await swipeAway(within(sheet().getByText('Bench Press (Barbell)').parent!.parent!), 'Slett sett 1');

    expect(sheet().getByText('Alle sett er ferdige')).toBeTruthy();
    expect(getWorkoutView(db, workoutId)!.exercises).toHaveLength(2);

    await fireEvent.press(sheet().getByText('Fullfør økt'));
    await fireEvent.press(summary().getByText('Fullfør'));
    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(getWorkoutView(db, workoutId)!.exercises.map((e) => e.name)).toEqual(['Squat (Barbell)']);
  });

  it('Given the sheet, when I press ✕ on an exercise, then it leaves the sheet at once without a question, the workout keeps it until «Fullfør», and finishing saves without it, done sets too', async () => {
    tick(1);
    addEmptySets(1);
    addBenchWithOneEmptySet();
    const bench = getWorkoutView(db, workoutId)!.exercises[1]!;
    updateSet(deps, bench.sets[0]!.id, { weightKg: 80, reps: 5 }, true);
    await pressFinish();
    await fireEvent.press(sheet().getByRole('button', { name: 'Fjern Squat (Barbell)' }));

    expect(notify).not.toHaveBeenCalled();
    expect(sheet().queryByText('Squat (Barbell)')).toBeNull();
    expect(getWorkoutView(db, workoutId)!.exercises).toHaveLength(2);

    await fireEvent.press(sheet().getByText('Fullfør økt'));
    await fireEvent.press(summary().getByText('Fullfør'));
    expect(getActiveWorkoutId(db, USER)).toBeNull();
    const saved = getWorkoutView(db, workoutId)!;
    expect(saved.exercises.map((e) => [e.name, e.sets.length])).toEqual([['Bench Press (Barbell)', 1]]);
  });

  it('Given an exercise removed with ✕, when I go back from the summary, then the workout still has it', async () => {
    tick(1);
    addBenchWithOneEmptySet();
    await pressFinish();
    await fireEvent.press(sheet().getByRole('button', { name: 'Fjern Bench Press (Barbell)' }));
    await fireEvent.press(sheet().getByText('Fullfør økt'));
    expect(summary().queryByText(/Bench Press/)).toBeNull();

    await fireEvent.press(summary().getByText('Tilbake'));
    expect(getActiveWorkoutId(db, USER)).toBe(workoutId);
    expect(getWorkoutView(db, workoutId)!.exercises.map((e) => e.name)).toEqual(['Squat (Barbell)', 'Bench Press (Barbell)']);
  });

  it('Given ✕ on an exercise, «Fullfør økt» and «Avbryt» on «Ingen fullførte sett», when I tap «Fullfør» again and finish, then that exercise is back and still saved', async () => {
    tick(1);
    addEmptySets(1);
    addBenchWithOneEmptySet();
    const view = getWorkoutView(db, workoutId)!;
    updateSet(deps, view.exercises[0]!.sets[1]!.id, { weightKg: 90, reps: 5 }); // typed, not ticked
    updateSet(deps, view.exercises[1]!.sets[0]!.id, { weightKg: 80, reps: 5 });
    await pressFinish();
    await fireEvent.press(sheet().getByRole('button', { name: 'Fjern Squat (Barbell)' }));
    await fireEvent.press(sheet().getByText('Fullfør økt'));
    expect(dialogTitle()).toBe('Ingen fullførte sett');
    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));

    // Back on the workout and «Fullfør» again: nothing is left out any more.
    await fireEvent.press(screen.getByText('Fullfør'));
    expect(sheet().getByText('Squat (Barbell)')).toBeTruthy();
    for (const check of sheet().getAllByText('✓')) await fireEvent.press(check);
    await fireEvent.press(sheet().getByText('Fullfør økt'));
    await fireEvent.press(summary().getByText('Fullfør'));

    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(getWorkoutView(db, workoutId)!.exercises.map((e) => [e.name, e.sets.length])).toEqual([
      ['Squat (Barbell)', 2],
      ['Bench Press (Barbell)', 1],
    ]);
  });

  it('Given ✕ removes the only exercise with done sets, when I tap «Fullfør økt», then I see «Ingen fullførte sett» and am asked to discard', async () => {
    tick(1);
    addEmptySets(1);
    await pressFinish();
    await fireEvent.press(sheet().getByRole('button', { name: 'Fjern Squat (Barbell)' }));

    expect(sheet().getByText('Ingen fullførte sett')).toBeTruthy();
    await fireEvent.press(sheet().getByText('Fullfør økt'));
    expect(screen.queryByTestId('finish-summary')).toBeNull();
    expect(dialogTitle()).toBe('Ingen fullførte sett');
    expect(dialogButtons()).toBeTruthy();
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets).toHaveLength(2);
  });

  it('Given the sheet, when I choose «Fortsett økten», then the workout stays active with all its sets', async () => {
    tick(1);
    addEmptySets(1);
    await pressFinish();
    await fireEvent.press(sheet().getByText('Fortsett økten'));
    expect(screen.queryByTestId('incomplete-sets')).toBeNull();
    expect(getActiveWorkoutId(db, USER)).toBe(workoutId);
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets).toHaveLength(2);
  });

  it('Given the sheet, when I choose «Fullfør økt» and «Fullfør», then only the done sets are saved and I see «Økt lagret»', async () => {
    tick(1);
    addEmptySets(1);
    await pressFinish();
    await fireEvent.press(sheet().getByText('Fullfør økt'));
    await fireEvent.press(summary().getByText('Fullfør'));
    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets).toHaveLength(1);
    expect(titles().at(-1)).toBe('Økt lagret');
  });

  it('Given no set is done, when I tap «Fullfør», then I am asked to discard as before and nothing is saved', async () => {
    await pressFinish();
    expect(dialogTitle()).toBe('Ingen fullførte sett');
    expect(dialogButtons()).toBeTruthy();
    expect(getActiveWorkoutId(db, USER)).toBe(workoutId);
  });

  it('Given no set is done, when I tap «Fullfør» and then «Forkast», then the workout is discarded', async () => {
    await pressFinish();
    expect(onDiscard).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onDiscard).toHaveBeenCalledTimes(1);
  });

  it('Given saving fails, when I tap «Fullfør», then no «Økt lagret» is shown', async () => {
    tick(1);
    await pressFinish(() => fail(WORKOUT_ERRORS.saveFailed));
    await fireEvent.press(summary().getByText('Fullfør'));
    expect(titles()).not.toContain('Økt lagret');
  });

  it('Given a weight typed in the last set without dismissing the keyboard, when I tap «Fullfør» and «Fullfør», then the weight is included in the summary and in history', async () => {
    tick(1);
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={() => finishWorkout(deps, USER, workoutId)} />
      </I18nextProvider>,
    );

    await fireEvent.changeText(screen.getByDisplayValue('100'), '120');
    await fireEvent.press(screen.getByText('Fullfør'));

    expect(summary().getByText('600 kg')).toBeTruthy();
    await fireEvent.press(summary().getByText('Fullfør'));

    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.weightKg).toBe(120);
  });

  it('Given a weight typed in a set without dismissing the keyboard, when I tap «Minimer», then the typed weight is saved before minimizing', async () => {
    tick(1);
    let weightAtMinimize: number | null = null;
    const onMinimize = jest.fn(() => {
      weightAtMinimize = getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.weightKg;
    });
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={() => finishWorkout(deps, USER, workoutId)} onMinimize={onMinimize} />
      </I18nextProvider>,
    );

    await fireEvent.changeText(screen.getByDisplayValue('100'), '125');
    await fireEvent.press(screen.getByText('Lukk'));

    expect(onMinimize).toHaveBeenCalledTimes(1);
    expect(weightAtMinimize).toBe(125);
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.weightKg).toBe(125);
  });

  it('Given an exercise note typed without dismissing the keyboard, when I tap «Fullfør» and «Fullfør», then the note is saved in history', async () => {
    tick(1);
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={() => finishWorkout(deps, USER, workoutId)} />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: /^Flere valg for/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Legg til notat' }));
    await fireEvent.changeText(screen.getByPlaceholderText('Legg til notat for øvelsen…'), 'Deep pause');
    await fireEvent.press(screen.getByText('Fullfør'));
    await fireEvent.press(summary().getByText('Fullfør'));

    expect(getWorkoutView(db, workoutId)!.exercises[0]!.notes).toBe('Deep pause');
  });

  it('Given a weight typed without blurring, when flush triggers Keyboard.dismiss and onEndEditing before stored updates, then the set is only saved once', async () => {
    tick(1);
    const onSetSaved = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={() => finishWorkout(deps, USER, workoutId)} onSetSaved={onSetSaved} />
      </I18nextProvider>,
    );

    const input = screen.getByDisplayValue('100');
    await fireEvent.changeText(input, '120');

    // Simulate the OS firing onEndEditing synchronously inside Keyboard.dismiss during flush.
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {
      fireEvent(input, 'endEditing');
    });

    await fireEvent.press(screen.getByText('Fullfør'));
    dismissSpy.mockRestore();

    expect(onSetSaved).toHaveBeenCalledTimes(1);
    expect(getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.weightKg).toBe(120);
  });

  it('Given a completed set whose required reps are cleared without blurring, when I tap «Fullfør», then finish uses post-flush stats and prompts to discard instead of opening summary', async () => {
    tick(1);
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={() => finishWorkout(deps, USER, workoutId)} />
      </I18nextProvider>,
    );

    await fireEvent.changeText(screen.getByDisplayValue('5'), '');
    await fireEvent.press(screen.getByText('Fullfør'));

    // Clearing reps un-ticked the only set -> 0 completed sets -> empty-workout alert, not summary sheet.
    expect(screen.queryByTestId('finish-summary')).toBeNull();
    expect(dialogTitle()).toBe('Ingen fullførte sett');
  });

  it('Given an invalid draft weight, when I tap «Fullfør» or «Lukk», then finish and minimize are blocked', async () => {
    tick(1);
    const onMinimize = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={() => finishWorkout(deps, USER, workoutId)} onMinimize={onMinimize} />
      </I18nextProvider>,
    );

    await fireEvent.changeText(screen.getByDisplayValue('100'), '.');
    await fireEvent.press(screen.getByText('Fullfør'));
    expect(screen.queryByTestId('finish-summary')).toBeNull();

    await fireEvent.press(screen.getByText('Lukk'));
    expect(onMinimize).not.toHaveBeenCalled();
  });

  it('Given an incomplete set in the incomplete-sets sheet, when I type an invalid weight and tap «Fullfør økt», then finishing is blocked', async () => {
    tick(1);
    addEmptySets(1);
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={() => finishWorkout(deps, USER, workoutId)} />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByText('Fullfør'));
    const sheet = within(screen.getByTestId('incomplete-sets'));
    await fireEvent.changeText(sheet.getByPlaceholderText('kg'), '.');
    await fireEvent.press(sheet.getByText('Fullfør økt'));

    expect(screen.getByTestId('incomplete-sets')).toBeTruthy();
    expect(screen.queryByTestId('finish-summary')).toBeNull();
  });
});
