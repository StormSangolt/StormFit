import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import type { ReactElement } from 'react';
import { Platform } from 'react-native';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { PeriodPicker } from '@/modules/stats';

const pick = (testID: string, date: Date) =>
  act(() => screen.getByTestId(testID).props.onValueChange({ type: 'set' }, date));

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
  afterEach(() => jest.restoreAllMocks());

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

  test('Given Egendefinert, when I pick from and to in the calendar, then the range is passed on and from can never come after to (#109)', async () => {
    const onChange = jest.fn();
    await render(tree(<PeriodPicker value="3m" onChange={onChange} today={TODAY} />));

    await fireEvent.press(screen.getByTestId('period-picker-button'));
    await fireEvent.press(screen.getByTestId('period-picker-option-custom'));

    expect(screen.getByTestId('period-picker-from').props.value).toEqual(new Date(2026, 9, 1));
    expect(screen.getByTestId('period-picker-to').props.value).toEqual(new Date(2026, 11, 16));
    expect(screen.getByTestId('period-picker-to').props.maximumDate).toEqual(TODAY);

    await pick('period-picker-to', new Date(2026, 11, 1));
    await pick('period-picker-from', new Date(2026, 11, 10));
    // The end follows a later start, and days before the start cannot be chosen as the end.
    expect(screen.getByTestId('period-picker-to').props.value).toEqual(new Date(2026, 11, 10));
    expect(screen.getByTestId('period-picker-to').props.minimumDate).toEqual(new Date(2026, 11, 10));

    await pick('period-picker-to', new Date(2026, 11, 16));
    await fireEvent.press(screen.getByTestId('period-picker-apply'));

    expect(onChange).toHaveBeenCalledWith('custom', {
      from: new Date(2026, 11, 10, 0, 0, 0, 0),
      to: new Date(2026, 11, 16, 23, 59, 59, 999),
    });
    expect(screen.queryByTestId('period-picker-sheet')).toBeNull();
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
    expect(screen.getByTestId('period-picker-from').props.value).toEqual(new Date(2026, 0, 5));
    expect(screen.getByTestId('period-picker-to').props.value).toEqual(new Date(2026, 1, 10));
  });

  test('Given Android, when I tap a date and choose in the calendar dialog, then the dialog opens with the right limits and the date is set; cancelling changes nothing', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const open = jest.mocked(DateTimePickerAndroid.open);
    open.mockClear();
    const onChange = jest.fn();
    await render(tree(<PeriodPicker value="3m" onChange={onChange} today={TODAY} />));
    await fireEvent.press(screen.getByTestId('period-picker-button'));
    await fireEvent.press(screen.getByTestId('period-picker-option-custom'));

    await fireEvent.press(screen.getByTestId('period-picker-from'));
    expect(open).toHaveBeenCalledTimes(1);
    const args = open.mock.calls[0]![0];
    expect(args.mode).toBe('date');
    expect(args.value).toEqual(new Date(2026, 9, 1));
    expect(args.maximumDate).toEqual(TODAY);

    // Cancel: the dialog never calls onValueChange, so applying still gives the old range.
    await fireEvent.press(screen.getByTestId('period-picker-apply'));
    expect(onChange).toHaveBeenLastCalledWith('custom', {
      from: new Date(2026, 9, 1, 0, 0, 0, 0),
      to: new Date(2026, 11, 16, 23, 59, 59, 999),
    });

    await fireEvent.press(screen.getByTestId('period-picker-button'));
    await fireEvent.press(screen.getByTestId('period-picker-option-custom'));
    await fireEvent.press(screen.getByTestId('period-picker-from'));
    await act(async () => open.mock.calls[1]![0].onValueChange?.({ type: 'set' } as never, new Date(2026, 10, 5)));
    await fireEvent.press(screen.getByTestId('period-picker-apply'));
    expect(onChange).toHaveBeenLastCalledWith('custom', {
      from: new Date(2026, 10, 5, 0, 0, 0, 0),
      to: new Date(2026, 11, 16, 23, 59, 59, 999),
    });
  });

  test('Given Android, when I open the end date, then days before the start and after today cannot be chosen (#109)', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const open = jest.mocked(DateTimePickerAndroid.open);
    open.mockClear();
    await render(tree(<PeriodPicker value="3m" onChange={jest.fn()} today={TODAY} />));
    await fireEvent.press(screen.getByTestId('period-picker-button'));
    await fireEvent.press(screen.getByTestId('period-picker-option-custom'));

    await fireEvent.press(screen.getByTestId('period-picker-to'));
    expect(open.mock.calls[0]![0].minimumDate).toEqual(new Date(2026, 9, 1));
    expect(open.mock.calls[0]![0].maximumDate).toEqual(TODAY);
  });
});
