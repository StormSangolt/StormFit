import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import * as errorView from '@/lib/ErrorView';
import type { Result } from '@/lib/result';
import { ConfirmDialogHost } from '@/lib/ui';
import {
  finishWorkoutAndUpdateRoutine,
  getRoutine,
  saveRoutine,
  startRoutine,
  workoutChangesRoutine,
  type RepositoryDeps,
} from '@/modules/routines';
import {
  ActiveWorkoutScreen,
  addExercisesToWorkout,
  createRestTimer,
  finishWorkout,
  getActiveWorkoutId,
  getWorkoutView,
  updateSet,
  type FinishDetails,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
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

jest.setTimeout(30_000);

describe('update the routine from the finish summary (#110)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let routineId: string;
  let workoutId: string;
  let notify: jest.SpyInstance;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
    const saved = saveRoutine(deps, USER, {
      name: 'Push',
      exercises: [{ exerciseId: SQUAT, targetSets: 2 }],
    });
    if (!saved.ok) throw new Error(saved.code);
    routineId = saved.value;
    const started = startRoutine(deps, USER, routineId);
    if (!started.ok) throw new Error(started.code);
    workoutId = started.value;
    notify = jest.spyOn(errorView, 'notify').mockImplementation(() => undefined);
  });

  afterEach(() => notify.mockRestore());

  function tickAll() {
    for (const exercise of getWorkoutView(db, workoutId)!.exercises) {
      for (const set of exercise.sets) updateSet(deps, set.id, { weightKg: 100, reps: 5 }, true);
    }
  }

  function addBenchAndTick() {
    expect(addExercisesToWorkout(deps, USER, workoutId, [BENCH]).ok).toBe(true);
    tickAll();
  }

  function Live({
    onFinish,
    onFinishAndUpdateRoutine,
  }: {
    onFinish: (details?: FinishDetails) => Result<unknown>;
    onFinishAndUpdateRoutine: (details?: FinishDetails) => Result<unknown>;
  }) {
    const workout = getWorkoutView(db, workoutId)!;
    const routine = getRoutine(db, USER, routineId);
    const changed = routine ? workoutChangesRoutine(routine, workout) : false;
    const timer = createRestTimer({
      now: () => T0,
      alarm: { schedule: async () => null, cancel: async () => undefined },
    });
    return (
      <>
        <ActiveWorkoutScreen
          workout={workout}
          previousSets={new Map()}
          restTimer={timer}
          restByExercise={{}}
          onSetRest={() => ({ ok: true, value: undefined })}
          onAddExercises={jest.fn()}
          onMinimize={jest.fn()}
          onChangeSet={() => ({ ok: true, value: undefined })}
          onAddSet={jest.fn()}
          onDeleteSet={() => null}
          onRestoreSet={jest.fn()}
          onFinish={onFinish}
          onFinishAndUpdateRoutine={changed ? onFinishAndUpdateRoutine : undefined}
          onDiscard={jest.fn()}
          onMoveExercise={jest.fn()}
        />
        <ConfirmDialogHost />
      </>
    );
  }

  async function openSummary(onFinish = jest.fn(() => ({ ok: true as const, value: undefined })), onFinishAndUpdateRoutine = jest.fn(() => ({ ok: true as const, value: undefined }))) {
    await render(
      <I18nextProvider i18n={i18n}>
        <Live onFinish={onFinish} onFinishAndUpdateRoutine={onFinishAndUpdateRoutine} />
      </I18nextProvider>,
    );
    await fireEvent.press(screen.getByText('Fullfør'));
    return { onFinish, onFinishAndUpdateRoutine, summary: () => within(screen.getByTestId('finish-summary')) };
  }

  const alerts = () => (notify.mock.calls as NotifyCall[]).map((c) => c[0]);

  it('Given a workout from «Push» where I added an exercise, when I tap «Fullfør», then I see both «Fullfør» and «Fullfør og oppdater rutinen», and updating saves the exercises to «Push»', async () => {
    addBenchAndTick();
    const onFinishAndUpdateRoutine = jest.fn(() => finishWorkoutAndUpdateRoutine(deps, USER, workoutId));

    const { summary } = await openSummary(jest.fn(() => ({ ok: true as const, value: undefined })), onFinishAndUpdateRoutine);

    expect(summary().getByText('Fullfør')).toBeTruthy();
    expect(summary().getByText('Fullfør og oppdater rutinen')).toBeTruthy();

    await fireEvent.press(summary().getByText('Fullfør og oppdater rutinen'));

    expect(onFinishAndUpdateRoutine).toHaveBeenCalledTimes(1);
    expect(getRoutine(db, USER, routineId)!.exercises.map((e) => [e.exerciseId, e.targetSets])).toEqual([
      [SQUAT, 2],
      [BENCH, 1],
    ]);
    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(alerts()).toEqual(['Økt lagret']);
  });

  it('Given the choice, when I only tap «Fullfør», then the routine is unchanged', async () => {
    addBenchAndTick();
    const onFinish = jest.fn(() => finishWorkout(deps, USER, workoutId));

    const { summary, onFinishAndUpdateRoutine } = await openSummary(onFinish);

    await fireEvent.press(summary().getByText('Fullfør'));

    expect(onFinishAndUpdateRoutine).not.toHaveBeenCalled();
    expect(getRoutine(db, USER, routineId)!.exercises.map((e) => [e.exerciseId, e.targetSets])).toEqual([[SQUAT, 2]]);
    expect(getActiveWorkoutId(db, USER)).toBeNull();
    expect(alerts()).toEqual(['Økt lagret']);
  });

  it('Given a workout from a routine without changes, when I tap «Fullfør», then the update choice is not shown', async () => {
    tickAll();

    const { summary } = await openSummary();

    expect(summary().getByText('Fullfør')).toBeTruthy();
    expect(summary().queryByText('Fullfør og oppdater rutinen')).toBeNull();
  });

  it('Given an empty workout from a routine, when I tap «Fullfør», then I am asked to discard and the update choice is not shown', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <Live
          onFinish={jest.fn(() => ({ ok: true as const, value: undefined }))}
          onFinishAndUpdateRoutine={jest.fn(() => ({ ok: true as const, value: undefined }))}
        />
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByText('Fullfør'));

    expect(screen.getByTestId('confirm-dialog-title').props.children).toBe('Ingen fullførte sett');
    expect(screen.queryByText('Fullfør og oppdater rutinen')).toBeNull();
  });
});
