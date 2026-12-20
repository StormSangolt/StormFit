import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Keyboard, TextInput } from 'react-native';

import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { ActiveWorkoutScreen, createRestTimer, type WorkoutView } from '@/modules/workout';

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

const WORKOUT: WorkoutView = {
  id: 'w-1',
  userId: 'u-1',
  routineId: null,
  title: 'Test workout',
  startedAt: new Date('2026-12-13T10:00:00Z'),
  endedAt: null,
  notes: null,
  visibility: 'private',
  exercises: [
    {
      id: 'we-1',
      exerciseId: 'ex-1',
      name: 'Bench Press',
      type: 'weight_reps',
      position: 0,
      notes: null,
      defaultRestSec: 90,
      artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
      sets: [
        {
          id: 's-1',
          position: 0,
          setKind: 'normal',
          weightKg: 80,
          reps: 8,
          durationS: null,
          distanceM: null,
          completedAt: null,
        },
        {
          id: 's-2',
          position: 1,
          setKind: 'normal',
          weightKg: 80,
          reps: 8,
          durationS: null,
          distanceM: null,
          completedAt: null,
        },
      ],
    },
  ],
};

describe('Ticking a set complete does not auto-focus the next set', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('Given two incomplete sets, when ticking set 1 complete, then focus does not jump to set 2 and the keyboard is dismissed', async () => {
    const focusSpy = jest.spyOn(TextInput.prototype, 'focus').mockImplementation(() => undefined);
    const dismissSpy = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const onChangeSet = jest.fn(() => ok());
    const store = createPreferencesStore(memoryStore());
    const timer = createRestTimer({
      now: () => new Date('2026-12-13T10:00:00Z'),
      alarm: { schedule: async () => null, cancel: async () => undefined },
    });

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <ActiveWorkoutScreen
            workout={WORKOUT}
            previousSets={new Map()}
            restTimer={timer}
            restByExercise={{}}
            onSetRest={jest.fn(() => ok())}
            onChangeSet={onChangeSet}
            onDeleteSet={jest.fn(() => null)}
            onRestoreSet={jest.fn(() => ok())}
            onAddSet={jest.fn()}
            onAddExercises={jest.fn()}
            onMoveExercise={jest.fn(() => ok())}
            onMinimize={jest.fn()}
            onFinish={jest.fn(() => ok())}
            onDiscard={jest.fn(() => ok())}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    const checkButtons = screen.getAllByText('✓');
    // Index 0 is the column header «✓», index 1 is set 1's tick button.
    await fireEvent.press(checkButtons[1]!);

    expect(onChangeSet).toHaveBeenCalledWith('s-1', { weightKg: 80, reps: 8 }, true);
    expect(focusSpy).not.toHaveBeenCalled();
    expect(dismissSpy).toHaveBeenCalledTimes(1);
  });
});
