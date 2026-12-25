import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Keyboard } from 'react-native';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import {
  addExercisesToWorkout,
  addSet,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

import { FinishSummarySheet } from '../FinishSummarySheet';
import { IncompleteSetsSheet } from '../IncompleteSetsSheet';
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

async function workoutWithOneDoneAndOneOpenSet() {
  let n = 0;
  const db: AppDb = await createTestDb();
  const deps: RepositoryDeps = {
    db,
    now: () => T0,
    newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  };
  db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  const workoutId = startEmptyWorkout(deps, USER);
  addExercisesToWorkout(deps, USER, workoutId, [SQUAT]);
  const exerciseId = getWorkoutView(db, workoutId)!.exercises[0]!.id;
  addSet(deps, exerciseId);
  const view = getWorkoutView(db, workoutId)!;
  updateSet(deps, view.exercises[0]!.sets[0]!.id, { weightKg: 100, reps: 5 }, true);
  return { workout: getWorkoutView(db, workoutId)! };
}

const hasDragDismiss = () =>
  screen.container.queryAll((node) => node.props.keyboardDismissMode === 'on-drag').length;

describe('dismiss keyboard in the two workout sheets (#297)', () => {
  beforeEach(() => jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true));
  afterEach(() => jest.restoreAllMocks());

  it('Given the finish summary with a text field, when I tap outside the fields, then the keyboard is dismissed and the sheet stays open', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const onBack = jest.fn();
    const { workout } = await workoutWithOneDoneAndOneOpenSet();

    await render(
      <I18nextProvider i18n={i18n}>
        <FinishSummarySheet workout={workout} onBack={onBack} onSave={jest.fn()} />
      </I18nextProvider>,
    );

    await fireEvent(screen.getByText('Oppsummering'), 'responderRelease');

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onBack).not.toHaveBeenCalled();
    expect(hasDragDismiss()).toBe(1);
  });

  it('Given the incomplete sets sheet, when I tap outside the set fields, then the keyboard is dismissed', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const onClose = jest.fn();
    const { workout } = await workoutWithOneDoneAndOneOpenSet();

    await render(
      <I18nextProvider i18n={i18n}>
        <IncompleteSetsSheet
          workout={workout}
          previousSets={new Map()}
          onChangeSet={() => ({ ok: true, value: undefined })}
          onDeleteSet={jest.fn()}
          onClose={onClose}
          onFinish={jest.fn()}
        />
      </I18nextProvider>,
    );

    await fireEvent(screen.getByText('1 sett er ikke ferdig'), 'responderRelease');

    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(hasDragDismiss()).toBe(1);
  });

  it('Given the incomplete sets sheet, when I tap the kg field, then the app keypad opens, and Android back closes only the keypad (#327)', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);
    const onClose = jest.fn();
    const { workout } = await workoutWithOneDoneAndOneOpenSet();
    await render(
      <I18nextProvider i18n={i18n}>
        <IncompleteSetsSheet
          workout={workout}
          previousSets={new Map()}
          onChangeSet={() => ({ ok: true, value: undefined })}
          onDeleteSet={jest.fn()}
          onClose={onClose}
          onFinish={jest.fn()}
        />
      </I18nextProvider>,
    );
    const open = workout.exercises[0]!.sets[1]!;
    const kg = () => screen.getByTestId(`set-input-${open.id}-weight`);
    expect(kg().props.showSoftInputOnFocus).toBe(false);

    await fireEvent(kg(), 'focus');
    await fireEvent.press(screen.getByTestId('keypad-digit-9'));
    expect(kg().props.value).toBe('9');
    expect(screen.queryByText('Fullfør økt')).toBeNull();

    // iOS has no back button: a tap outside the fields closes the keypad too, though no system keyboard is open.
    dismiss.mockClear();
    await fireEvent(screen.getByText('1 sett er ikke ferdig'), 'responderRelease');
    expect(dismiss).toHaveBeenCalled();
    dismiss.mockClear();

    await fireEvent(screen.getByTestId('incomplete-sets-modal'), 'requestClose');
    expect(dismiss).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
