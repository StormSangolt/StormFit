import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { ConfirmDialogHost } from '@/lib/ui';
import {
  addExercisesToWorkout,
  createRestTimer,
  discardWorkout,
  endWorkoutAndStopRest,
  getActiveWorkoutStart,
  type RepositoryDeps,
  ResumeBubble,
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

describe('discard the workout from the resume bubble', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  });

  async function renderBubble() {
    const workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT]);
    const timer = createRestTimer({ now: () => T0, alarm: { schedule: async () => null, cancel: async () => undefined } });
    timer.start(90, 'set-1');
    const onPress = jest.fn();
    const onDiscard = jest.fn(() => endWorkoutAndStopRest(() => discardWorkout(deps, USER, workoutId), timer));
    await render(
      <I18nextProvider i18n={i18n}>
        <ResumeBubble startedAt={T0} onPress={onPress} onDiscard={onDiscard} />
        <ConfirmDialogHost />
      </I18nextProvider>,
    );
    return { onPress, onDiscard, timer };
  }

  it('Given the bubble, when I tap the trash can, then I get «Forkaste økten?» with «Avbryt» and «Forkast»', async () => {
    await renderBubble();
    await fireEvent.press(screen.getByRole('button', { name: 'Forkast økt' }));
    expect(screen.getByTestId('confirm-dialog-title').props.children).toBe('Forkaste økten?');
    expect(screen.getByRole('button', { name: 'Avbryt' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Forkast' })).toBeTruthy();
  });

  it('Given the confirmation, when I tap «Avbryt», then the workout is untouched', async () => {
    const { onDiscard } = await renderBubble();
    await fireEvent.press(screen.getByRole('button', { name: 'Forkast økt' }));
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Avbryt' }));
    });
    expect(onDiscard).not.toHaveBeenCalled();
    expect(getActiveWorkoutStart(db, USER)).toEqual(T0);
  });

  it('Given the confirmation, when I tap «Forkast», then the workout is deleted, the rest stops and the bubble has nothing to show', async () => {
    const { timer } = await renderBubble();
    await fireEvent.press(screen.getByRole('button', { name: 'Forkast økt' }));
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Forkast' }));
    });
    expect(getActiveWorkoutStart(db, USER)).toBeNull();
    expect(timer.get()).toBeNull();
  });

  it('Given the bubble, when I tap the bubble outside the trash can, then the workout opens as before', async () => {
    const { onPress, onDiscard } = await renderBubble();
    await fireEvent.press(screen.getByRole('button', { name: 'Fortsett økt' }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(onDiscard).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('Given a running rest timer, when viewing the resume bubble, then it counts down every second and reverts to «Fortsett økt» at 0 (#89)', async () => {
    jest.useFakeTimers();
    try {
      let now = T0;
      const timer = createRestTimer({ now: () => now, alarm: { schedule: async () => null, cancel: async () => undefined } });
      timer.start(30, 'set-1');
      const onPress = jest.fn();

      await render(
        <I18nextProvider i18n={i18n}>
          <ResumeBubble startedAt={T0} restTimer={timer} onPress={onPress} onDiscard={jest.fn()} />
        </I18nextProvider>,
      );

      expect(screen.getByText('Hvile 0:30')).toBeTruthy();

      await act(async () => {
        now = new Date(T0.getTime() + 5_000);
        jest.advanceTimersByTime(500);
      });
      expect(screen.getByText('Hvile 0:25')).toBeTruthy();

      await act(async () => {
        now = new Date(T0.getTime() + 31_000);
        jest.advanceTimersByTime(500);
      });
      expect(screen.getByText('Fortsett økt')).toBeTruthy();
      await fireEvent.press(screen.getByRole('button', { name: 'Fortsett økt' }));
      expect(onPress).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
