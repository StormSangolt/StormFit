import { fireEvent, render, screen, within } from '@testing-library/react-native';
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
const WORKOUTS = [new Date(2026, 11, 3, 18, 0), new Date(2026, 11, 7, 18, 0), new Date(2026, 9, 1, 18, 0), new Date(2025, 4, 20, 18, 0)];

const press = (testID: string) => fireEvent.press(screen.getByTestId(testID));
const field = (end: 'from' | 'to') => screen.getByTestId(`period-picker-${end}`).props.accessibilityLabel;
const day = (n: number) => screen.getByTestId(`day-calendar-day-${n}`);
const title = () => [screen.getByTestId('day-calendar-title')].map((n) => within(n).getByText(/20/).props.children)[0];

async function openCustom(onChange = jest.fn()) {
  await render(tree(<PeriodPicker value="3m" onChange={onChange} today={TODAY} loadWorkoutDates={() => WORKOUTS} />));
  await press('period-picker-button');
  await press('period-picker-option-custom');
}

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
    await openCustom(onChange);
    expect([field('from'), field('to')]).toEqual(['Fra: 1. okt. 2026', 'Til: 16. des. 2026']);

    await press('period-picker-to');
    await press('day-calendar-day-1');
    await press('period-picker-from');
    await press('day-calendar-next');
    await press('day-calendar-next');
    await press('day-calendar-day-10');
    // The end follows a later start, and days before the start cannot be chosen as the end.
    expect([field('from'), field('to')]).toEqual(['Fra: 10. des. 2026', 'Til: 10. des. 2026']);
    await press('period-picker-to');
    expect([9, 10, 16, 17].map((n) => day(n).props.accessibilityState.disabled)).toEqual([true, false, false, true]);
    expect(screen.getByTestId('day-calendar-prev').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId('day-calendar-next').props.accessibilityState.disabled).toBe(true);

    await press('day-calendar-day-16');
    await press('period-picker-apply');
    expect(onChange).toHaveBeenCalledWith('custom', {
      from: new Date(2026, 11, 10, 0, 0, 0, 0),
      to: new Date(2026, 11, 16, 23, 59, 59, 999),
    });
    expect(screen.queryByTestId('period-picker-sheet')).toBeNull();
  });

  test('Given workouts, when the calendar opens, then training days and the chosen day are marked and the week starts on Monday (#109)', async () => {
    await openCustom();
    await press('period-picker-to');

    expect(title()).toBe('Desember 2026 ▾');
    expect(screen.getAllByTestId('day-calendar-weekday').map((n) => n.props.children)).toEqual(['Man', 'Tir', 'Ons', 'Tor', 'Fre', 'Lør', 'Søn']);
    expect(day(3).props.accessibilityLabel).toMatch(/3\. desember 2026, trening$/);
    expect(day(4).props.accessibilityLabel).toMatch(/4\. desember 2026$/);
    expect([15, 16].map((n) => day(n).props.accessibilityState.selected)).toEqual([false, true]);
  });

  test('Given the calendar, when I tap the month name, then I can jump to another month and year, but not past today (#109)', async () => {
    await openCustom();
    await press('period-picker-from');
    await press('day-calendar-title');
    expect(within(screen.getByTestId('day-calendar-month-12')).getByText('2 økter')).toBeTruthy();
    expect(within(screen.getByTestId('day-calendar-month-10')).getByText('1 økt')).toBeTruthy();
    expect(screen.getByTestId('day-calendar-next').props.accessibilityState.disabled).toBe(true);

    await press('day-calendar-prev');
    await press('day-calendar-month-5');
    expect(title()).toBe('Mai 2025 ▾');
    await press('day-calendar-day-20');
    expect(field('from')).toBe('Fra: 20. mai 2025');
  });

  test('Given an open calendar, when I go back, then the dates are unchanged', async () => {
    await openCustom();
    await press('period-picker-from');
    await press('day-calendar-prev');
    await press('period-picker-back');
    expect([field('from'), field('to')]).toEqual(['Fra: 1. okt. 2026', 'Til: 16. des. 2026']);
  });

  test('Given an open calendar, when I press back on Android, then only the calendar closes, and the next back closes the sheet', async () => {
    await openCustom();
    await press('period-picker-from');
    await fireEvent(screen.getByTestId('day-calendar-title'), 'requestClose');
    expect(screen.queryByTestId('day-calendar-title')).toBeNull();
    expect(screen.getByTestId('period-picker-sheet')).toBeTruthy();

    await fireEvent(screen.getByTestId('period-picker-from'), 'requestClose');
    expect(screen.queryByTestId('period-picker-sheet')).toBeNull();
  });

  test('Given no workouts and a start in March last year, when I step a year back for the end, then it stops at March (#109)', async () => {
    await render(
      tree(
        <PeriodPicker value="custom" onChange={jest.fn()} today={TODAY} customRange={{ from: new Date(2025, 2, 10), to: new Date(2026, 0, 5) }} />,
      ),
    );
    await press('period-picker-button');
    await press('period-picker-to');
    await press('day-calendar-title');
    await press('day-calendar-prev');
    expect(title()).toBe('2025 ▴');
    expect(screen.getByTestId('day-calendar-prev').props.accessibilityState.disabled).toBe(true);
    expect([2, 3].map((n) => screen.getByTestId(`day-calendar-month-${n}`).props.accessibilityState)).toEqual([
      { selected: false, disabled: true },
      { selected: true, disabled: false },
    ]);
    await press('day-calendar-title');
    expect(title()).toBe('Mars 2025 ▾');
    expect(day(10).props.accessibilityLabel).not.toMatch(/trening/);
  });

  test('Given the selected period, when the picker renders, then the button shows it, with the dates for a custom range, and the range prefills the fields', async () => {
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
    expect(screen.getByText('5. jan. 2026 – 10. feb. 2026 ▾')).toBeTruthy();
    expect(screen.getByTestId('period-picker-button').props.accessibilityLabel).toBe('Egendefinert: 5. jan. 2026 – 10. feb. 2026');
    await fireEvent.press(screen.getByTestId('period-picker-button'));
    expect([field('from'), field('to')]).toEqual(['Fra: 5. jan. 2026', 'Til: 10. feb. 2026']);
  });
});
