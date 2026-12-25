import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ConfirmDialogHost } from '@/lib/ui';
import {
  addExercisesToWorkout,
  finishWorkout,
  getWorkoutView,
  ReplaceLosesSetsDialog,
  updateSet,
  WorkoutDetailScreen,
  WorkoutHistoryCard,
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

/** A finished workout with one ticked squat set, as the history shows it. */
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

describe('deleting a workout from the history card', () => {
  let onDelete: jest.Mock;
  let workout: WorkoutView;

  beforeEach(async () => {
    workout = await savedWorkout();
    onDelete = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutHistoryCard workout={workout} onPress={jest.fn()} onDelete={onDelete} />
        <ConfirmDialogHost />
      </I18nextProvider>,
    );
  });

  const deleteButton = () => screen.getByRole('button', { name: /^Slett økten fra / });

  it('Given a saved workout, then the card has a delete button a screen reader names with the date', () => {
    expect(deleteButton()).toBeTruthy();
  });

  it('Given the delete button, when I tap it, then I must confirm «Slette økten?» before it is deleted', async () => {
    await fireEvent.press(deleteButton());
    expect(screen.getByTestId('confirm-dialog-title').props.children).toBe('Slette økten?');
    expect(onDelete).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Slett økt' }));
    });
    expect(onDelete).toHaveBeenCalledWith(workout.id);
  });

  it('Given the card, when I hold it, then nothing is deleted or asked', async () => {
    await fireEvent(screen.getByText('1 × Squat (Barbell)'), 'longPress');
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('Given the card, when I press and hold it, then it scales to 0.97 and back through PressableScale', async () => {
    const card = () => screen.getByTestId(`workout-card-${workout.id}`);
    const scale = () => {
      const style = StyleSheet.flatten(card().props.style);
      const transform = style?.transform;
      return Array.isArray(transform) && typeof transform[0] === 'object' ? transform[0].scale : undefined;
    };

    expect(scale()).toBe(1);
    await fireEvent(card(), 'pressIn');
    expect(scale()).toBe(0.97);
    await fireEvent(card(), 'pressOut');
    expect(scale()).toBe(1);
  });

  it('Given the card has an onPress handler, then a screen reader announces the whole card as a button', () => {
    expect(screen.getByTestId(`workout-card-${workout.id}`).props.accessibilityRole).toBe('button');
  });

  it('Given WorkoutDetailScreen, when I tap delete and confirm in ConfirmDialog, then onDelete runs with the workout id', async () => {
    const detailDelete = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutDetailScreen workout={workout} onBack={jest.fn()} onDelete={detailDelete} />
        <ConfirmDialogHost />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: /^Slett økten fra / }));
    expect(screen.getByTestId('confirm-dialog-title').props.children).toBe('Slette økten?');
    expect(detailDelete).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    });
    expect(detailDelete).toHaveBeenCalledWith(workout.id);
  });

  it('Given ReplaceLosesSetsDialog without a root dialog host, when user cancels or confirms, then onConfirm runs only when confirmed', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    const view = await render(
      <I18nextProvider i18n={i18n}>
        <ReplaceLosesSetsDialog count={2} onConfirm={onConfirm} onCancel={onCancel} />
      </I18nextProvider>,
    );
    expect(screen.getByTestId('confirm-dialog-title').props.children).toBe('Erstatte øvelsen?');
    expect(screen.getByTestId('confirm-dialog-message').props.children).toBe(
      '2 avhukede sett slettes fordi den nye øvelsen logger andre felter.',
    );

    await fireEvent.press(screen.getByTestId('confirm-dialog-cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('confirm-dialog-confirm'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    view.unmount();
  });
});
