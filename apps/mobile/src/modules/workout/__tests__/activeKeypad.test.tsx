import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Keyboard, Platform, TextInput } from 'react-native';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { ok } from '@/lib/result';
import { ActiveWorkoutScreen, createRestTimer, SetRow, type WorkoutSet, type WorkoutView } from '@/modules/workout';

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

const set = (id: string, position: number): WorkoutSet => ({
  id,
  position,
  setKind: 'normal',
  weightKg: 80,
  reps: 8,
  durationS: null,
  distanceM: null,
  completedAt: null,
});

const WORKOUT: WorkoutView = {
  id: 'w1',
  userId: 'u1',
  title: null,
  notes: null,
  visibility: 'private',
  startedAt: new Date('2026-12-10T17:00:00.000Z'),
  endedAt: null,
  routineId: null,
  exercises: [
    {
      id: 'we1',
      exerciseId: 'fee12acb-75aa-5991-ad21-fc490ba2b131',
      name: 'Bench Press (Barbell)',
      type: 'weight_reps',
      artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
      position: 0,
      defaultRestSec: 90,
      notes: null,
      sets: [set('s1', 0), set('s2', 1)],
    },
  ],
};

async function renderScreen(onChangeSet = jest.fn(() => ok())) {
  const restTimer = createRestTimer({
    now: () => new Date('2026-12-10T17:00:00.000Z'),
    alarm: { schedule: jest.fn(), cancel: jest.fn() },
  });
  await render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(memoryStore())}>
        <ActiveWorkoutScreen
          workout={WORKOUT}
          previousSets={new Map()}
          restTimer={restTimer}
          restByExercise={{}}
          onSetRest={jest.fn(() => ok())}
          onChangeSet={onChangeSet}
          onDeleteSet={jest.fn(() => null)}
          onRestoreSet={jest.fn()}
          onAddSet={jest.fn()}
          onAddExercises={jest.fn()}
          onMoveExercise={jest.fn()}
          onMinimize={jest.fn()}
          onFinish={jest.fn(() => ok())}
          onDiscard={jest.fn()}
        />
      </PreferencesProvider>
    </I18nextProvider>,
  );
  return onChangeSet;
}

const input = (id: string) => screen.getByTestId(id);
const press = async (testID: string) => {
  await fireEvent.press(screen.getByTestId(testID));
};
const focus = async (testID: string) => {
  await act(async () => {
    await fireEvent(input(testID), 'focus');
  });
};

describe('App keypad in the active workout (#48)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('Given a set in the active workout, when I tap the kg field, then the app keypad opens instead of the system keyboard, with ±2,5 and «Neste»', async () => {
    await renderScreen();
    expect(screen.queryByTestId('number-keypad')).toBeNull();
    expect(input('set-input-s1-weight').props.showSoftInputOnFocus).toBe(false);

    await focus('set-input-s1-weight');

    expect(screen.getByTestId('number-keypad')).toBeTruthy();
    expect(screen.getByText('+2,5')).toBeTruthy();
    expect(screen.getByText('−2,5')).toBeTruthy();
    expect(screen.getByText(',')).toBeTruthy();
    expect(screen.getByText('Neste')).toBeTruthy();

    await press('keypad-plus');
    expect(input('set-input-s1-weight').props.value).toBe('82,5');
  });

  test.each([
    ['ios', true],
    ['android', false],
  ] as const)('Given %s and the app keypad open, when a touch starts outside, then the screen takes it: %s, so the list still scrolls on Android (#163, #301)', async (os, takes) => {
    const platform = jest.replaceProperty(Platform, 'OS', os);
    try {
      await renderScreen();
      await focus('set-input-s1-weight');
      expect(screen.root!.props.onStartShouldSetResponder()).toBe(takes);
    } finally {
      platform.restore();
    }
  });

  test.each([
    ['ios', undefined],
    ['android', 'next'],
  ] as const)('Given %s, when the app keypad is used, then the field has the return key %s, so iOS adds no button of its own (#301)', async (os, key) => {
    const platform = jest.replaceProperty(Platform, 'OS', os);
    try {
      await renderScreen();
      expect(input('set-input-s1-weight').props.returnKeyType).toBe(key);
    } finally {
      platform.restore();
    }
  });

  test('Given a set in the active workout, when I tap the reps field, then the keypad steps by 1 and typing replaces the value', async () => {
    await renderScreen();
    expect(input('set-input-s1-reps').props.showSoftInputOnFocus).toBe(false);

    await focus('set-input-s1-reps');
    expect(screen.getByText('+1')).toBeTruthy();
    await press('keypad-digit-1');
    await press('keypad-digit-2');

    expect(input('set-input-s1-reps').props.value).toBe('12');
  });

  test('Given «Neste», when on kg then the cursor goes to reps, and on reps to the next set', async () => {
    const focusSpy = jest.spyOn(TextInput.prototype, 'focus').mockImplementation(function (this: {
      props: { testID?: string };
    }) {
      focused.push(this.props.testID);
    });
    const focused: (string | undefined)[] = [];
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    await renderScreen();

    await focus('set-input-s1-weight');
    await press('keypad-next');
    expect(focused).toEqual(['set-input-s1-reps']);
    await focus('set-input-s1-reps');
    await press('keypad-next');
    expect(focused).toEqual(['set-input-s1-reps', 'set-input-s2-weight']);

    await focus('set-input-s2-reps');
    await press('keypad-next');
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(focusSpy).toHaveBeenCalledTimes(2);
  });

  const spyOnFocus = () => {
    const focused: (string | undefined)[] = [];
    jest.spyOn(TextInput.prototype, 'focus').mockImplementation(function (this: { props: { testID?: string } }) {
      focused.push(this.props.testID);
    });
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    return { focused, dismiss };
  };
  // Index 0 is the column header «✓»; the set rows follow.
  const tick = async (row: number) => {
    await fireEvent.press(screen.getAllByText('✓')[row]!);
  };

  test('Given the keypad is open, when I tick the set, then the cursor goes to the first field of the next set (#300)', async () => {
    const { focused, dismiss } = spyOnFocus();
    await renderScreen();
    await focus('set-input-s1-reps');

    await tick(1);

    expect(focused).toEqual(['set-input-s2-weight']);
    expect(dismiss).not.toHaveBeenCalled();
  });

  test('Given the keypad is open, when I tick the last set, then the keypad closes (#300)', async () => {
    const { focused, dismiss } = spyOnFocus();
    await renderScreen();
    await focus('set-input-s2-reps');

    await tick(2);

    expect(focused).toEqual([]);
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  test('Given the keypad is open, when I untick a set, then the cursor stays (#300)', async () => {
    const { focused } = spyOnFocus();
    await renderScreen();
    await tick(1);
    await focus('set-input-s1-reps');

    await tick(1);

    expect(focused).toEqual([]);
  });

  test('Given a value typed on the keypad, when the field loses focus, then the set is saved as before and the keypad closes', async () => {
    const onChangeSet = await renderScreen();

    await focus('set-input-s1-weight');
    await press('keypad-digit-9');
    await press('keypad-digit-0');
    await act(async () => {
      await fireEvent(input('set-input-s1-weight'), 'blur');
      await fireEvent(input('set-input-s1-weight'), 'endEditing');
    });

    expect(onChangeSet).toHaveBeenCalledWith('s1', { weightKg: 90, reps: 8 }, undefined);
    expect(screen.queryByTestId('number-keypad')).toBeNull();
  });

  test('Given a set row outside the active workout, when shown, then the system keyboard is used', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <SetRow
            index={0}
            set={set('s1', 0)}
            fields={['weight', 'reps']}
            required={['weight', 'reps']}
            previous={null}
            onChange={jest.fn(() => ok())}
            canDelete={false}
            onDelete={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(input('set-input-s1-weight').props.showSoftInputOnFocus).toBe(true);
    expect(input('set-input-s1-reps').props.showSoftInputOnFocus).toBe(true);
  });
});
