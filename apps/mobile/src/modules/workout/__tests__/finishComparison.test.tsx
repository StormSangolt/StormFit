import { act, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Keyboard, Platform } from 'react-native';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { loadWorkoutComparison } from '@/modules/stats';
import {
  addExercisesToWorkout,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
  type WorkoutView,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

import { FinishSummarySheet } from '../FinishSummarySheet';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

describe('comparison in the finish summary (#154)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let now: Date;

  beforeEach(async () => {
    db = await createTestDb();
    let n = 0;
    now = new Date('2026-12-01T17:00:00.000Z');
    deps = { db, now: () => now, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  });

  /** Starts a workout on `day` with one ticked squat set of `weightKg` × 5. */
  function squat(day: string, weightKg: number): string {
    now = new Date(`${day}T17:00:00.000Z`);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT]);
    updateSet(deps, getWorkoutView(db, id)!.exercises[0]!.sets[0]!.id, { weightKg, reps: 5 }, true);
    return id;
  }

  async function renderSummary(workoutId: string, compare = (w: WorkoutView) => loadWorkoutComparison(db, USER, w)) {
    await render(
      <I18nextProvider i18n={i18n}>
        <FinishSummarySheet
          workout={getWorkoutView(db, workoutId)!}
          compare={compare}
          onBack={jest.fn()}
          onSave={jest.fn()}
        />
      </I18nextProvider>,
    );
  }

  it('Given earlier squats, when the summary opens, then volume change, new records and progress are shown', async () => {
    finishWorkout(deps, USER, squat('2026-12-01', 100));

    await renderSummary(squat('2026-12-08', 105));

    const section = within(screen.getByTestId('finish-comparison'));
    expect(section.getByText('Volum: +25 kg (+5 %)')).toBeTruthy();
    expect(section.getByText('Squat (Barbell): ny rekord (vekt, beregnet 1RM, volum)')).toBeTruthy();
  });

  it('Given a lighter workout than last time, then the drop is shown without any progress line', async () => {
    finishWorkout(deps, USER, squat('2026-12-01', 100));

    await renderSummary(squat('2026-12-08', 90));

    const section = within(screen.getByTestId('finish-comparison'));
    expect(section.getByText('Volum: −50 kg (−10 %)')).toBeTruthy();
    expect(section.queryByText(/Squat/)).toBeNull();
  });

  it('Given an assisted exercise with more help than last time, then it is not counted as progress', async () => {
    db.update(exercises).set({ type: 'bodyweight_assisted' }).run();
    finishWorkout(deps, USER, squat('2026-12-01', 20));

    await renderSummary(squat('2026-12-08', 30));

    expect(screen.queryByTestId('finish-comparison')).toBeNull();
  });

  it('Given no earlier workout, then there is no comparison', async () => {
    await renderSummary(squat('2026-12-08', 100));

    expect(screen.queryByTestId('finish-comparison')).toBeNull();
  });

  it('Given the history cannot be read, then the summary still opens', async () => {
    await renderSummary(squat('2026-12-08', 100), () => null as never);

    expect(screen.getByTestId('finish-summary')).toBeTruthy();
    expect(screen.queryByTestId('finish-comparison')).toBeNull();
  });

  it.each([
    ['ios', false],
    ['android', true],
  ] as const)('Given %s, when the keyboard is open, then the numbers above the fields are shown: %s (#301)', async (os, shown) => {
    const listeners = new Map<string, () => void>();
    const platform = jest.replaceProperty(Platform, 'OS', os);
    const listen = jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, run: () => void) => {
      listeners.set(event, run);
      return { remove: jest.fn() };
    }) as unknown as typeof Keyboard.addListener);
    try {
      await renderSummary(squat('2026-12-01', 100));
      const duration = i18n.t('workout:field.duration');
      expect(screen.getByText(duration)).toBeTruthy();
      await act(async () => listeners.get('keyboardWillShow')?.());
      expect(screen.queryByText(duration) !== null).toBe(shown);
      expect(screen.getByText(i18n.t('workout:finish.button'))).toBeTruthy();
      await act(async () => listeners.get('keyboardWillHide')?.());
      expect(screen.getByText(duration)).toBeTruthy();
    } finally {
      listen.mockRestore();
      platform.restore();
    }
  });
});
