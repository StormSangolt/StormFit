import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPushGuard } from '@/lib/navigation';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import {
  ActiveWorkoutScreen,
  createRestTimer,
  WorkoutDetailScreen,
  type WorkoutSet,
  type WorkoutView,
} from '@/modules/workout';

const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';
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

const SET: WorkoutSet = {
  id: 's1',
  position: 0,
  setKind: 'normal',
  weightKg: 80,
  reps: 8,
  durationS: null,
  distanceM: null,
  completedAt: null,
};

function benchWorkout(endedAt: Date | null = null): WorkoutView {
  return {
    id: 'w1',
    userId: 'u1',
    title: null,
    notes: null,
    visibility: 'private',
    startedAt: new Date('2026-12-10T17:00:00.000Z'),
    endedAt,
    routineId: null,
    exercises: [
      {
        id: 'we1',
        exerciseId: BENCH,
        name: 'Bench Press (Barbell)',
        type: 'weight_reps',
        artwork: NO_ARTWORK,
        position: 0,
        defaultRestSec: 90,
        notes: null,
        sets: [SET],
      },
    ],
  };
}

function renderActive(handlers: { onOpenExercise: jest.Mock; onChangeSet?: jest.Mock; onMinimize?: jest.Mock }) {
  const restTimer = createRestTimer({
    now: () => new Date('2026-12-10T17:00:00.000Z'),
    alarm: { schedule: jest.fn(), cancel: jest.fn() },
  });
  return render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(memoryStore())}>
        <ActiveWorkoutScreen
          workout={benchWorkout()}
          previousSets={new Map()}
          restTimer={restTimer}
          restByExercise={{}}
          onSetRest={() => ({ ok: true, value: undefined })}
          onAddExercises={jest.fn()}
          onOpenExercise={handlers.onOpenExercise}
          onMinimize={handlers.onMinimize ?? jest.fn()}
          onChangeSet={handlers.onChangeSet ?? jest.fn(() => ({ ok: true, value: undefined }))}
          onAddSet={jest.fn()}
          onDeleteSet={() => null}
          onRestoreSet={jest.fn()}
          onFinish={() => ({ ok: true, value: undefined })}
          onMoveExercise={jest.fn()}
          onDiscard={jest.fn()}
        />
      </PreferencesProvider>
    </I18nextProvider>,
  );
}

/** «⋯» on the card, then one of its choices. */
async function chooseInMenu(label: string) {
  await act(async () => {
    fireEvent.press(screen.getByTestId('exercise-menu-we1'));
  });
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: label }));
  });
}

describe('exercise page entry points (#33)', () => {
  test('Given an active workout with bench press, when I tap the name, then the exercise page opens for bench press and the workout stays as it was', async () => {
    const onOpenExercise = jest.fn();
    const onMinimize = jest.fn();
    await renderActive({ onOpenExercise, onMinimize });

    await act(async () => {
      fireEvent.press(screen.getByRole('link', { name: 'Åpne øvelsessiden for Bench Press (Barbell)' }));
    });

    expect(onOpenExercise).toHaveBeenCalledWith(BENCH);
    // Nothing is closed or collapsed: back from the exercise page shows the same workout.
    expect(onMinimize).not.toHaveBeenCalled();
    expect(screen.getByTestId('exercise-body-we1')).toBeTruthy();
    expect(screen.getByDisplayValue('80')).toBeTruthy();
  });

  test('Given an exercise in the active workout, when the card is shown, then the whole name can be read: it wraps in one size and is never cut (#155)', async () => {
    await renderActive({ onOpenExercise: jest.fn() });
    const name = screen.getByText('Bench Press (Barbell)');
    expect(name.props.numberOfLines).toBeUndefined();
    expect(name.props.adjustsFontSizeToFit).toBeUndefined();
    // The artwork is its own control beside the name.
    expect(within(screen.getByTestId('exercise-name-we1')).queryByTestId('exercise-artwork-we1')).toBeNull();
  });

  test('Given an exercise in the active workout, when I tap its artwork, then the exercise page opens (#155)', async () => {
    const onOpenExercise = jest.fn();
    await renderActive({ onOpenExercise });
    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-artwork-we1'));
    });
    expect(onOpenExercise).toHaveBeenCalledWith(BENCH);
  });

  test('Given an uncommitted weight in a set field, when I tap the exercise name, then the weight is saved before the exercise page opens', async () => {
    const onOpenExercise = jest.fn();
    const onChangeSet = jest.fn(() => ({ ok: true as const, value: undefined }));
    await renderActive({ onOpenExercise, onChangeSet });

    await fireEvent.changeText(screen.getByDisplayValue('80'), '85');
    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-name-we1'));
    });

    expect(onChangeSet).toHaveBeenCalledWith('s1', expect.objectContaining({ weightKg: 85 }), undefined);
    expect(onOpenExercise).toHaveBeenCalledWith(BENCH);
    expect(onChangeSet.mock.invocationCallOrder[0]!).toBeLessThan(onOpenExercise.mock.invocationCallOrder[0]!);
  });

  test('Given a weight that cannot be saved, when I tap the exercise name, then the exercise page does not open and the typed value stays', async () => {
    const onOpenExercise = jest.fn();
    const onChangeSet = jest.fn(() => ({ ok: false as const, code: 'SP-WORKOUT-001' }));
    await renderActive({ onOpenExercise, onChangeSet });

    await fireEvent.changeText(screen.getByDisplayValue('80'), '85');
    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-name-we1'));
    });

    expect(onChangeSet).toHaveBeenCalled();
    expect(onOpenExercise).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('85')).toBeTruthy();
  });

  test('Given the route wiring with the push guard, when I double-tap the exercise name, then the exercise page is pushed once', async () => {
    const push = jest.fn();
    // Same guard as safePush in app/workout/active.tsx, with a fixed clock: both taps land inside the cooldown.
    const guard = createPushGuard(push, 350, () => 1_000);
    await renderActive({
      onOpenExercise: jest.fn((id: string) => guard.push({ pathname: '/exercise/[id]', params: { id } })),
    });

    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-name-we1'));
      fireEvent.press(screen.getByTestId('exercise-name-we1'));
    });

    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith({ pathname: '/exercise/[id]', params: { id: BENCH } });
  });

  test('Given an exercise card without an exercise page link, when rendered, then the name is not a separate control and still collapses the sets', async () => {
    const restTimer = createRestTimer({
      now: () => new Date('2026-12-10T17:00:00.000Z'),
      alarm: { schedule: jest.fn(), cancel: jest.fn() },
    });
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <ActiveWorkoutScreen
            workout={benchWorkout()}
            previousSets={new Map()}
            restTimer={restTimer}
            restByExercise={{}}
            onSetRest={() => ({ ok: true, value: undefined })}
            onAddExercises={jest.fn()}
            onMinimize={jest.fn()}
            onChangeSet={jest.fn(() => ({ ok: true as const, value: undefined }))}
            onAddSet={jest.fn()}
            onDeleteSet={() => null}
            onRestoreSet={jest.fn()}
            onFinish={() => ({ ok: true, value: undefined })}
            onMoveExercise={jest.fn()}
            onDiscard={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.queryByTestId('exercise-name-we1')).toBeNull();
    await chooseInMenu('Skjul sett');
    expect(screen.queryByTestId('exercise-body-we1')).toBeNull();
  });

  test('Given an exercise card that opens the exercise page by name, when I choose «Skjul sett» in the menu, then the sets collapse and the page does not open', async () => {
    const onOpenExercise = jest.fn();
    await renderActive({ onOpenExercise });

    await chooseInMenu('Skjul sett');

    expect(screen.queryByTestId('exercise-body-we1')).toBeNull();
    expect(onOpenExercise).not.toHaveBeenCalled();
    // The name is still what you hold to drag.
    expect(screen.getByAccessibilityHint('Hold inne og dra for å flytte')).toBeTruthy();
  });

  test('Given a finished workout with bench press, when I tap the exercise name, then the exercise page opens for bench press', async () => {
    const onOpenExercise = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <WorkoutDetailScreen
          workout={benchWorkout(new Date('2026-12-10T18:00:00.000Z'))}
          onBack={jest.fn()}
          onDelete={jest.fn()}
          onOpenExercise={onOpenExercise}
        />
      </I18nextProvider>,
    );

    fireEvent.press(screen.getByRole('link', { name: 'Åpne øvelsessiden for Bench Press (Barbell)' }));

    expect(onOpenExercise).toHaveBeenCalledWith(BENCH);
  });
});
