import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { StyleSheet } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import { useReducedMotion, withSpring } from 'react-native-reanimated';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, PreferencesProvider } from '@/lib/preferences';
import { SPRING } from '@/lib/ui';

import { DayCalendar } from '../DayCalendar';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const store = createPreferencesStore({ getItemSync: () => null, setItemSync: () => undefined });
const WIDTH = 320;

async function open(props: { value: Date; minimumDate?: Date; onPick?: (day: Date) => void }) {
  await render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={store}>
        <DayCalendar onPick={jest.fn()} maximumDate={new Date(2026, 11, 16)} workoutDates={[]} {...props} />
      </PreferencesProvider>
    </I18nextProvider>,
  );
  await act(async () => {
    fireEvent(screen.getByTestId('day-calendar-swipe-area'), 'layout', {
      nativeEvent: { layout: { width: WIDTH, height: 264 } },
    });
  });
}

type Pan = {
  onUpdate: (e: { translationX: number }) => void;
  onDeactivate: (e: { translationX: number; velocityX: number; canceled: boolean }) => void;
};
const pan = () => jest.mocked(usePanGesture).mock.lastCall?.[0] as unknown as Pan;
const drag = (translationX: number) => act(async () => pan().onUpdate({ translationX }));
const release = (translationX: number, velocityX = 0) =>
  act(async () => pan().onDeactivate({ translationX, velocityX, canceled: false }));
const title = () => within(screen.getByTestId('day-calendar-title')).getByText(/20/).props.children;

describe('DayCalendar: swipe between months (#214)', () => {
  beforeEach(() => jest.clearAllMocks());

  test('Given October, when I swipe right and then left, then September and October show, with the shared spring', async () => {
    await open({ value: new Date(2026, 9, 1) });

    await release(120, 300);
    expect(title()).toBe('September 2026 ▾');
    expect(withSpring).toHaveBeenLastCalledWith(WIDTH, { ...SPRING, velocity: 300 });

    await release(-120, -300);
    expect(title()).toBe('Oktober 2026 ▾');
  });

  test('Given October, when I press the arrow, then the month slides the same way as a swipe does', async () => {
    await open({ value: new Date(2026, 9, 1) });

    await fireEvent.press(screen.getByTestId('day-calendar-prev'));

    expect(title()).toBe('September 2026 ▾');
    expect(withSpring).toHaveBeenLastCalledWith(WIDTH, SPRING);
  });

  test('Given a drag past the middle, when I have not let go, then the title already shows that month', async () => {
    await open({ value: new Date(2026, 9, 1) });

    await drag(180);
    expect(title()).toBe('September 2026 ▾');
    await drag(20);
    expect(title()).toBe('Oktober 2026 ▾');
  });

  test('Given only October to December can be chosen, when I swipe past either end, then the calendar stays', async () => {
    await open({ value: new Date(2026, 9, 5), minimumDate: new Date(2026, 9, 3) });
    expect(screen.queryByTestId('day-calendar-prev-page', { includeHiddenElements: true })).toBeNull();

    await drag(200);
    expect(title()).toBe('Oktober 2026 ▾');
    await release(200, 900);
    expect(title()).toBe('Oktober 2026 ▾');

    await release(-120);
    await release(-120);
    await release(-120);
    expect(title()).toBe('Desember 2026 ▾');
    expect(screen.queryByTestId('day-calendar-next-page', { includeHiddenElements: true })).toBeNull();
  });

  test.each([
    ['off', false, true],
    ['on', true, false],
  ])('Given «reduce motion» is %s, when I go from days to months, then the content fades only if motion is allowed', async (_, reduced, fades) => {
    jest.mocked(useReducedMotion).mockReturnValue(reduced);
    try {
      await open({ value: new Date(2026, 9, 1) });
      await fireEvent.press(screen.getByTestId('day-calendar-title'));
      const { entering, exiting } = screen.getByTestId('day-calendar-months').props;
      expect([entering !== undefined, exiting !== undefined]).toEqual([fades, fades]);
    } finally {
      jest.mocked(useReducedMotion).mockReturnValue(false);
    }
  });

  test('Given I swiped to September, when I tap the 9th, then 9 September is chosen, and the hidden months are not read aloud', async () => {
    const onPick = jest.fn();
    await open({ value: new Date(2026, 9, 1), onPick });
    await release(120);

    await fireEvent.press(screen.getByTestId('day-calendar-day-9'));

    expect(onPick).toHaveBeenCalledWith(new Date(2026, 8, 9));
    const next = screen.getByTestId('day-calendar-next-page', { includeHiddenElements: true });
    expect(next.props).toMatchObject({ accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' });
    expect(StyleSheet.flatten(next.props.style)).toMatchObject({ left: 0, width: WIDTH });
  });
});
