import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Alert } from 'react-native';

import { defaultNS, resources } from '@/i18n/resources';
import { ok } from '@/lib/result';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { isUnusuallyHeavyWeight, SetRow, SOFT_MAX_WEIGHT_KG, type WorkoutSet } from '@/modules/workout';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map<string, string>(Object.entries(initial));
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
    reps: 5,
    durationS: null,
    distanceM: null,
    completedAt: null,
    ...overrides,
  };
}

describe('Soft warning for unusually heavy weight (#207)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('isUnusuallyHeavyWeight triggers strictly above 500 kg', () => {
    expect(SOFT_MAX_WEIGHT_KG).toBe(500);
    expect(isUnusuallyHeavyWeight(null)).toBe(false);
    expect(isUnusuallyHeavyWeight(500)).toBe(false);
    expect(isUnusuallyHeavyWeight(500.5)).toBe(true);
    expect(isUnusuallyHeavyWeight(600)).toBe(true);
  });

  test('Given 500 kg in the weight input, when saving, then it saves immediately without confirmation', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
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

    const weightInput = screen.getByPlaceholderText('kg');
    await fireEvent.changeText(weightInput, '500');
    await fireEvent(weightInput, 'endEditing');

    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId('set-heavy-weight-badge')).toBeNull();
    expect(screen.queryByTestId('set-heavy-weight-warning')).toBeNull();
    expect(onChange).toHaveBeenCalledWith({ weightKg: 500, reps: 5 }, undefined);
  });

  test('Given 600 kg in the weight input, when saving, then the weight field shows a discreet warning badge without an extra row until tapped; canceling keeps it editable and confirming saves 600 kg', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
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

    const weightInput = screen.getByPlaceholderText('kg');
    await fireEvent.changeText(weightInput, '600');
    await fireEvent(weightInput, 'endEditing');

    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('set-heavy-weight-badge')).toBeTruthy();
    expect(screen.queryByTestId('set-heavy-weight-warning')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();

    // Tapping the badge reveals «Rett vekt» / «Ja, lagre».
    await fireEvent.press(screen.getByTestId('set-heavy-weight-badge'));
    expect(screen.getByTestId('set-heavy-weight-warning')).toBeTruthy();
    expect(screen.getByText('Er du sikker på at det er 600 kg?')).toBeTruthy();

    // User cancels -> warning and badge dismiss, nothing saved, value stays in the input to edit.
    await fireEvent.press(screen.getByTestId('set-heavy-weight-cancel'));
    expect(screen.queryByTestId('set-heavy-weight-warning')).toBeNull();
    expect(screen.queryByTestId('set-heavy-weight-badge')).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue('600')).toBeTruthy();

    // Re-trigger, tap badge, and confirm -> 600 kg is saved and warning disappears.
    await fireEvent(weightInput, 'endEditing');
    await fireEvent.press(screen.getByTestId('set-heavy-weight-badge'));
    await fireEvent.press(screen.getByTestId('set-heavy-weight-confirm'));
    expect(screen.queryByTestId('set-heavy-weight-warning')).toBeNull();
    expect(screen.queryByTestId('set-heavy-weight-badge')).toBeNull();
    expect(onChange).toHaveBeenCalledWith({ weightKg: 600, reps: 5 }, undefined);
  });

  test('Given lbs unit and 1200 lbs (> 500 kg), when saving and tapping the warning badge, then the warning displays the weight in lbs', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const onChange = jest.fn(() => ok());
    const store = createPreferencesStore(memoryStore());
    store.set({ weightUnit: 'lbs' });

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

    const weightInput = screen.getByPlaceholderText('lbs');
    await fireEvent.changeText(weightInput, '1200');
    await fireEvent(weightInput, 'endEditing');

    expect(alertSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId('set-heavy-weight-badge')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('set-heavy-weight-badge'));
    expect(screen.getByTestId('set-heavy-weight-warning')).toBeTruthy();
    expect(screen.getByText(/lbs\?$/)).toBeTruthy();
    expect(onChange).not.toHaveBeenCalled();
  });
});
