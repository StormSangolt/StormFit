import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { copyFromPrevious, SetRow, type WorkoutSet } from '@/modules/workout';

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

function makeSet(overrides: Partial<WorkoutSet> = {}): WorkoutSet {
  return {
    id: 'set-1',
    position: 0,
    setKind: 'normal',
    weightKg: null,
    reps: null,
    durationS: null,
    distanceM: null,
    completedAt: null,
    ...overrides,
  };
}

describe('Tap Previous to copy values into set fields (#88)', () => {
  test('copyFromPrevious overwrites empty and filled fields, and returns null when no previous values exist', () => {
    expect(copyFromPrevious(['', ''], ['100', '5'])).toEqual(['100', '5']);
    expect(copyFromPrevious(['80', '8'], ['100', '5'])).toEqual(['100', '5']);
    expect(copyFromPrevious(['80', '8'], ['', ''])).toBeNull();
  });

  test('Given a previous set 100×5, when tapping the Previous cell on an empty or pre-filled set, then the inputs receive 100 and 5 without ticking the set', async () => {
    const onChange = jest.fn(() => ok());
    const store = createPreferencesStore(memoryStore());

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SetRow
            index={0}
            set={makeSet({ weightKg: 80, reps: 8 })}
            fields={['weight', 'reps']}
            required={['weight', 'reps']}
            previous={{ weightKg: 100, reps: 5, durationS: null, distanceM: null }}
            onChange={onChange}
            canDelete={false}
            onDelete={jest.fn()}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByTestId('set-previous-button'));

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ weightKg: 100, reps: 5 }, undefined);
    expect(screen.getByDisplayValue('100')).toBeTruthy();
    expect(screen.getByDisplayValue('5')).toBeTruthy();
  });

  test('Given no previous set, when rendering the set row, then there is no copy button and nothing happens', async () => {
    const onChange = jest.fn(() => ok());
    const store = createPreferencesStore(memoryStore());

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <SetRow
            index={0}
            set={makeSet()}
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

    expect(screen.queryByTestId('set-previous-button')).toBeNull();
    expect(screen.getByText('–')).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });
});
