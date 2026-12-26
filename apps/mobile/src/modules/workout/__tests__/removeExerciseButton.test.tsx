import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { ConfirmDialogHost } from '@/lib/ui';
import { ActiveWorkoutScreen, createRestTimer, type WorkoutSet, type WorkoutView } from '@/modules/workout';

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

async function renderScreen(onRemoveExercise: jest.Mock, workout = benchWorkout()) {
  const restTimer = createRestTimer({
    now: () => new Date('2026-12-10T17:00:00.000Z'),
    alarm: { schedule: jest.fn(), cancel: jest.fn() },
  });
  await render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(memoryStore())}>
        <ActiveWorkoutScreen
          workout={workout}
          previousSets={new Map()}
          restTimer={restTimer}
          restByExercise={{}}
          onSetRest={() => ({ ok: true, value: undefined })}
          onAddExercises={jest.fn()}
          onRemoveExercise={onRemoveExercise}
          onMinimize={jest.fn()}
          onChangeSet={() => ({ ok: true, value: undefined })}
          onAddSet={jest.fn()}
          onDeleteSet={() => null}
          onRestoreSet={jest.fn()}
          onFinish={() => ({ ok: true, value: undefined })}
          onMoveExercise={jest.fn()}
          onDiscard={jest.fn()}
        />
        <ConfirmDialogHost />
      </PreferencesProvider>
    </I18nextProvider>,
  );
}

/** «⋯» on the card, then «Slett øvelse». */
async function pressRemove() {
  await act(async () => {
    fireEvent.press(screen.getByTestId('exercise-menu-we1'));
  });
  await act(async () => {
    fireEvent.press(screen.getByRole('button', { name: 'Slett øvelse' }));
  });
}

describe('deleting an exercise from its menu (#205)', () => {
  test('Given a collapsed card, when I delete from the menu and confirm, then the app asks with the name and removes the exercise', async () => {
    const onRemove = jest.fn();
    await renderScreen(onRemove);
    await act(async () => {
      fireEvent.press(screen.getByTestId('exercise-menu-we1'));
    });
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Skjul sett' }));
    });

    await pressRemove();
    expect(screen.getByTestId('confirm-dialog-message').props.children).toContain('Bench Press (Barbell)');
    expect(onRemove).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Slett' }));
    });

    expect(onRemove).toHaveBeenCalledWith('we1');
  });

  test('Given the question, when I tap «Avbryt», then nothing changes', async () => {
    const onRemove = jest.fn();
    await renderScreen(onRemove);

    await pressRemove();
    await act(async () => {
      fireEvent.press(screen.getByRole('button', { name: 'Avbryt' }));
    });

    expect(onRemove).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(screen.getByTestId('exercise-card-we1')).toBeTruthy();
  });

  test('Given no exercises left, then the usual empty view is shown', async () => {
    await renderScreen(jest.fn(), { ...benchWorkout(), exercises: [] });
    expect(screen.getByText('Ingen øvelser ennå.')).toBeTruthy();
  });
});
