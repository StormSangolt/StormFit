import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import type { ReactElement } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { PeriodPicker } from '@/modules/stats';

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
    getItemSync: (key) => map.get(key) ?? null,
    setItemSync: (key, value) => void map.set(key, value),
  };
}

const tree = (ui: ReactElement) => (
  <I18nextProvider i18n={i18n}>
    <PreferencesProvider store={createPreferencesStore(memoryStore())}>{ui}</PreferencesProvider>
  </I18nextProvider>
);

const TODAY = new Date(2026, 11, 16, 12, 0);

describe('felles periodevelger (#54–#56)', () => {
  test('Given value and onChange, when I press the button, then a sheet with six periods opens and a choice calls onChange and closes the sheet', async () => {
    const onChange = jest.fn();
    await render(tree(<PeriodPicker value="3m" onChange={onChange} today={TODAY} />));

    expect(screen.queryByTestId('period-picker-sheet')).toBeNull();
    await fireEvent.press(screen.getByTestId('period-picker-button'));

    expect(screen.getByTestId('period-picker-sheet')).toBeTruthy();
    for (const label of ['1 mnd', '3 mnd', '6 mnd', '1 år', 'Livstid', 'Egendefinert']) {
      expect(screen.getByText(label)).toBeTruthy();
    }

    await fireEvent.press(screen.getByTestId('period-picker-option-6m'));
    expect(onChange).toHaveBeenCalledWith('6m');
    expect(screen.queryByTestId('period-picker-sheet')).toBeNull();
  });

  test('Given Egendefinert, when I choose from and to dates, then valid ranges are passed on and invalid ones show a message', async () => {
    const onChange = jest.fn();
    await render(tree(<PeriodPicker value="3m" onChange={onChange} today={TODAY} />));

    await fireEvent.press(screen.getByTestId('period-picker-button'));
    await fireEvent.press(screen.getByTestId('period-picker-option-custom'));

    expect(screen.getByTestId('period-picker-from').props.value).toBe('2026-10-01');
    expect(screen.getByTestId('period-picker-to').props.value).toBe('2026-12-16');

    await fireEvent.changeText(screen.getByTestId('period-picker-from'), '2026-12-10');
    await fireEvent.changeText(screen.getByTestId('period-picker-to'), '2026-12-01');
    await fireEvent.press(screen.getByTestId('period-picker-apply'));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('period-picker-error').props.children).toBe(
      'Fra-datoen må være før eller lik til-datoen.',
    );
    expect(screen.getByTestId('period-picker-sheet')).toBeTruthy();

    await fireEvent.changeText(screen.getByTestId('period-picker-to'), '2026-12-16');
    expect(screen.queryByTestId('period-picker-error')).toBeNull();
    await fireEvent.press(screen.getByTestId('period-picker-apply'));

    expect(onChange).toHaveBeenCalledWith('custom', {
      from: new Date(2026, 11, 10, 0, 0, 0, 0),
      to: new Date(2026, 11, 16, 23, 59, 59, 999),
    });
    expect(screen.queryByTestId('period-picker-sheet')).toBeNull();
  });

  test('Given Egendefinert and a malformed date, when I apply, then a date-format message is shown', async () => {
    const onChange = jest.fn();
    await render(tree(<PeriodPicker value="3m" onChange={onChange} today={TODAY} />));

    await fireEvent.press(screen.getByTestId('period-picker-button'));
    await fireEvent.press(screen.getByTestId('period-picker-option-custom'));
    await fireEvent.changeText(screen.getByTestId('period-picker-from'), '2026-02-30');
    await fireEvent.press(screen.getByTestId('period-picker-apply'));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId('period-picker-error').props.children).toBe('Skriv datoer som ÅÅÅÅ-MM-DD.');
    expect(screen.getByTestId('period-picker-sheet')).toBeTruthy();
  });

  test('Given the selected period, when the picker renders, then the button shows it and a custom range prefills the fields', async () => {
    const onChange = jest.fn();
    const view = await render(tree(<PeriodPicker value="3m" onChange={onChange} today={TODAY} />));
    expect(screen.getByText('3 mnd ▾')).toBeTruthy();

    await view.rerender(tree(<PeriodPicker value="all" onChange={onChange} today={TODAY} />));
    expect(screen.getByText('Livstid ▾')).toBeTruthy();

    await view.rerender(
      tree(
        <PeriodPicker
          value="custom"
          onChange={onChange}
          today={TODAY}
          customRange={{ from: new Date(2026, 0, 5), to: new Date(2026, 1, 10) }}
        />,
      ),
    );
    expect(screen.getByText('Egendefinert ▾')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('period-picker-button'));
    expect(screen.getByTestId('period-picker-from').props.value).toBe('2026-01-05');
    expect(screen.getByTestId('period-picker-to').props.value).toBe('2026-02-10');
  });
});
