import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { withSequence, withTiming } from 'react-native-reanimated';

import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { SetRow, type WorkoutSet } from '@/modules/workout';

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
    getItemSync: (key) => map.get(key) ?? null,
    setItemSync: (key, value) => void map.set(key, value),
  };
}

const SET: WorkoutSet = {
  id: 'set-1',
  position: 0,
  setKind: 'normal',
  weightKg: 80,
  reps: null,
  durationS: null,
  distanceM: null,
  completedAt: null,
};

describe('invalid set field shake (#171)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('Given a set missing a required field, when I tap check, then the missing field shakes ±6 px for about 300 ms in addition to the invalid marking, and typing still works', async () => {
    const onChange = jest.fn(() => ok());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <SetRow
            index={0}
            set={SET}
            fields={['weight', 'reps']}
            required={['weight', 'reps']}
            previous={null}
            onChange={onChange}
            canDelete={false}
            onDelete={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    const reps = screen.getByPlaceholderText('Reps');
    await fireEvent.press(screen.getByText('✓'));

    expect(onChange).not.toHaveBeenCalled();
    expect(StyleSheet.flatten(reps.props.style).borderWidth).toBe(2);
    expect(withSequence).toHaveBeenCalledTimes(1);
    const calls = (withTiming as jest.Mock).mock.calls;
    expect(calls.map(([value]) => value)).toEqual([6, -6, 6, -6, 6, 0]);
    expect(calls.reduce((sum, [, config]) => sum + config.duration, 0)).toBe(300);

    // The shake does not block typing or ticking once the field is filled in.
    await fireEvent.changeText(reps, '5');
    await fireEvent.press(screen.getByText('✓'));
    expect(onChange).toHaveBeenCalledWith({ weightKg: 80, reps: 5 }, true);
  });
});
