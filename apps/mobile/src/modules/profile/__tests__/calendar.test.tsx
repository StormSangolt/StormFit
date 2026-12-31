import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import * as GestureHandler from 'react-native-gesture-handler';
import { StyleSheet } from 'react-native';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import {
  buildMonthGrid,
  buildYearWeekMatrix,
  CalendarScreen,
  computeWeekStreaks,
  loadCalendarWorkouts,
  localDateKey,
  summarizeCalendarMonth,
  summarizeCalendarYear,
} from '@/modules/profile';
import { resolveMonthSwipeDelta } from '@/lib/ui';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  summarizeWorkout,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';

jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/i18n', () => ({ LANGUAGE_CHOICES: ['system', 'nb', 'en'], setLanguage: jest.fn(), storedLanguageChoice: () => 'system' }));
jest.mock('expo-sqlite', () => ({
  ...jest.requireActual('expo-sqlite'),
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));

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

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

/** The month pager's gesture. The month/year/more control above it slides too, and starts after 6 px. */
const pagerConfig = (pan: jest.Mock) =>
  pan.mock.calls.map(([config]) => config).filter((config) => config.activeOffsetX?.[1] !== 6).at(-1);

describe('Workout calendar (#119)', () => {
  let db: AppDb;
  let clock: Date;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    clock = new Date(2026, 11, 12, 12, 0, 0); // Sat 12 Dec 2026 (local)
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
  });

  function logWorkoutOn(year: number, monthIndex: number, day: number, title: string, kg = 80, reps = 8) {
    clock = new Date(year, monthIndex, day, 17, 0, 0);
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [BENCH]);
    const exId = getWorkoutView(db, id)!.exercises[0]!.id;
    updateSet(deps, addSet(deps, exId), { weightKg: kg, reps }, true);
    clock = new Date(year, monthIndex, day, 17, 50, 0);
    expect(finishWorkout(deps, USER, id, { title }).ok).toBe(true);
    return id;
  }

  test('Given workouts on Monday and Thursday this week, when opening the calendar offline, then both days are marked and tapping a day shows its workout', async () => {
    // Dec 2026: Mon 7 Dec, Thu 10 Dec
    logWorkoutOn(2026, 11, 7, 'Mandagspush', 100, 5);
    logWorkoutOn(2026, 11, 10, 'Torsdagspull', 90, 6);

    const loaded = loadCalendarWorkouts(db, USER);
    const month = summarizeCalendarMonth(loaded, 2026, 11);
    expect(Array.from(month.trainedDays).sort((a, b) => a - b)).toEqual([7, 10]);
    expect(month.workoutCount).toBe(2);
    expect(month.totalVolumeKg).toBe(100 * 5 + 90 * 6);

    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <CalendarScreen deps={deps} today={new Date(2026, 11, 12, 12, 0, 0)} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    // Before tapping a day, the 2x2 monthly stats card is shown.
    expect(screen.getByTestId('calendar-stats-card')).toBeTruthy();

    // Tapping Monday Dec 7 shows its workout right below the calendar.
    await fireEvent.press(screen.getByTestId('calendar-day-7'));
    expect(screen.getByTestId('calendar-selected-day-workouts')).toBeTruthy();
    expect(screen.getByText('Mandagspush')).toBeTruthy();
    expect(screen.queryByText('Torsdagspull')).toBeNull();

    // Tapping Thursday Dec 10 switches to Thursday's workout.
    await fireEvent.press(screen.getByTestId('calendar-day-10'));
    expect(screen.getByText('Torsdagspull')).toBeTruthy();
  });

  test('Given a date from the week card, when the calendar opens, then that month is shown with the day selected and both workouts listed', async () => {
    logWorkoutOn(2026, 10, 30, 'Morgenøkt');
    logWorkoutOn(2026, 10, 30, 'Kveldsøkt');

    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(memoryStore())}>
          <CalendarScreen deps={deps} initialDate="2026-11-30" today={new Date(2026, 11, 2, 12, 0, 0)} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    expect(screen.getByTestId('calendar-month-title').props.children).toBe('November 2026');
    expect(screen.getByTestId('calendar-selected-day-workouts')).toBeTruthy();
    expect(screen.getByText('Morgenøkt')).toBeTruthy();
    expect(screen.getByText('Kveldsøkt')).toBeTruthy();
  });

  test('Given workouts across November and December, when navigating months or zooming between Month, Year and Multi-year, then both the grid and stats card update', async () => {
    logWorkoutOn(2026, 10, 20, 'Nov økt', 80, 10);
    logWorkoutOn(2026, 10, 27, 'Nov økt 2', 80, 10);
    logWorkoutOn(2026, 11, 4, 'Des økt 1', 100, 5);
    logWorkoutOn(2026, 11, 11, 'Des økt 2', 100, 5);

    const loaded = loadCalendarWorkouts(db, USER);
    const today = new Date(2026, 11, 12, 12, 0, 0);
    const streaks = computeWeekStreaks(loaded, today);
    expect(streaks.currentStreakWeeks).toBe(4);
    expect(streaks.bestStreakWeeks).toBe(4);

    const year2026 = summarizeCalendarYear(loaded, 2026, today);
    expect(year2026.workoutCount).toBe(4);
    expect(year2026.trainedDateKeys.has(localDateKey(new Date(2026, 11, 11)))).toBe(true);

    const matrix = buildYearWeekMatrix(year2026.trainedDateKeys, 2026);
    expect(matrix).toHaveLength(7);
    expect(matrix[0]).toHaveLength(53);

    // Dec 2026 starts on Tuesday -> 1 leading null placeholder before day 1.
    const decGrid = buildMonthGrid(2026, 11);
    expect(decGrid[0]).toBeNull();
    expect(decGrid[1]).toBe(1);

    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <CalendarScreen deps={deps} today={today} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    // Switch to Year zoom -> shows 2026 and 12 mini-months.
    await fireEvent.press(screen.getByRole('radio', { name: 'År' }));
    expect(screen.getByTestId('calendar-year-title').props.children).toBe(2026);
    expect(screen.getByTestId('calendar-mini-month-10')).toBeTruthy();

    // Tapping November mini-month zooms straight into November in Month view.
    await fireEvent.press(screen.getByTestId('calendar-mini-month-10'));
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/november/i);

    // Switch to Multi-year zoom -> shows multi-year view and updated stats card.
    await fireEvent.press(screen.getByRole('radio', { name: 'Flere' }));
    expect(screen.getByTestId('calendar-multi-view')).toBeTruthy();
    expect(screen.getByTestId('calendar-multi-year-2026')).toBeTruthy();
    expect(screen.getByTestId('calendar-multi-year-2025')).toBeTruthy();
    expect(screen.getByTestId('calendar-multi-year-2024')).toBeTruthy();
    expect(screen.getByTestId('calendar-stats-card')).toBeTruthy();

    // Tapping a year block in Multi-year opens that year in Year view (#192).
    await fireEvent.press(screen.getByTestId('calendar-multi-year-2025'));
    expect(screen.getByTestId('calendar-year-title').props.children).toBe(2025);
  });

  test('Given the calendar, when I switch to the multi-year view, then the month letters row shows all 12 months', async () => {
    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <CalendarScreen deps={deps} today={new Date(2026, 11, 12, 12, 0, 0)} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    await fireEvent.press(screen.getByRole('radio', { name: 'Flere' }));

    const letters = screen.getByTestId('calendar-multi-month-letters');
    expect(letters.children).toHaveLength(12);
  });

  test('Given years of history, when opening Year or Multi-year, then the view stays as light as the Month view', async () => {
    logWorkoutOn(2025, 3, 2, 'Gammel økt');
    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <CalendarScreen deps={deps} today={new Date(2026, 11, 12, 12, 0, 0)} />
        </PreferencesProvider>
      </I18nextProvider>,
    );
    const count = (node: unknown): number => {
      if (!node || typeof node !== 'object') return 0;
      const n = node as { children?: unknown[] | null };
      return 1 + (n.children ?? []).reduce<number>((sum, c) => sum + count(c), 0);
    };
    const nodes = () => count(screen.toJSON());
    const month = nodes();
    await fireEvent.press(screen.getByRole('radio', { name: 'År' }));
    const year = nodes();
    await fireEvent.press(screen.getByRole('radio', { name: 'Flere' }));
    const multi = nodes();
    expect(year).toBeLessThan(month * 2);
    expect(multi).toBeLessThan(month * 2);
  });

  test('Given a workout on Dec 31 and a streak across a DST spring-forward week, when computing matrix and streaks, then Dec 31 is included and streak stays intact', () => {
    // Dec 31 2026 is Thursday of week 53 (index 52, day index 3).
    const keys = new Set([localDateKey(new Date(2026, 11, 31))]);
    const matrix = buildYearWeekMatrix(keys, 2026);
    expect(matrix[0]).toHaveLength(53);
    expect(matrix[3]![52]).toBe(true);

    // DST spring-forward in Europe/Oslo: Sun 29 Mar 2026 -> Mon 30 Mar 2026 has a 23h day in the prior week.
    // Workout logged Wed 25 Mar 2026; today is Tue 31 Mar 2026 (no workout yet this week).
    logWorkoutOn(2026, 2, 25, 'Mars økt', 80, 8);
    const loaded = loadCalendarWorkouts(db, USER);
    const streaks = computeWeekStreaks(loaded, new Date(2026, 2, 31, 12, 0, 0));
    expect(streaks.currentStreakWeeks).toBe(1);
    expect(streaks.bestStreakWeeks).toBe(1);
  });

  test('Given workouts across several years, when loading calendar workouts, then all are loaded newest first with duration and volume matching the workout summary', () => {
    const id1 = logWorkoutOn(2024, 0, 10, 'Eldst økt', 60, 10);
    const id2 = logWorkoutOn(2025, 5, 15, 'Midtre økt 1', 70, 8);
    const id3 = logWorkoutOn(2026, 11, 10, 'Nyeste økt', 85, 8);

    const loaded = loadCalendarWorkouts(db, USER);
    expect(loaded.map((w) => w.id)).toEqual([id3, id2, id1]);
    for (const w of loaded) {
      const s = summarizeWorkout(getWorkoutView(db, w.id)!, new Date());
      expect(w.durationS).toBe(s.durationS);
      expect(w.volumeKg).toBe(s.volumeKg);
    }
    expect(loaded[2]!.volumeKg).toBe(600);
  });

  test('Given December in month view (#221), when swiping left or right, then January or November is shown, vertical scroll is yielded via failOffsetY, and arrow buttons still work', async () => {
    expect(resolveMonthSwipeDelta(-60, 0)).toBe(1);
    expect(resolveMonthSwipeDelta(60, 0)).toBe(-1);
    expect(resolveMonthSwipeDelta(-10, -600)).toBe(1);
    expect(resolveMonthSwipeDelta(10, 600)).toBe(-1);
    expect(resolveMonthSwipeDelta(15, 100)).toBe(0);

    const panMock = GestureHandler.usePanGesture as jest.Mock;
    panMock.mockClear();

    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <CalendarScreen deps={deps} today={new Date(2026, 11, 12, 12, 0, 0)} />
        </PreferencesProvider>
      </I18nextProvider>,
    );

    type PanCfg = NonNullable<Parameters<typeof GestureHandler.usePanGesture>[0]>;
    type UpdateCallback = Extract<PanCfg['onUpdate'], (...args: never[]) => unknown>;
    type UpdateEvent = Parameters<UpdateCallback>[0];
    type DeactivateEvent = Parameters<NonNullable<PanCfg['onDeactivate']>>[0];
    const getPanConfig = (): PanCfg => pagerConfig(panMock) as PanCfg;
    const fireUpdate = (translationX: number) => {
      const onUpdate = getPanConfig().onUpdate;
      if (typeof onUpdate === 'function') onUpdate({ translationX } as UpdateEvent);
    };

    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/desember 2026/i);
    expect(getPanConfig().activeOffsetX).toEqual([-12, 12]);
    expect(getPanConfig().failOffsetY).toEqual([-15, 15]);

    // Measuring the pager viewport renders adjacent previous and next month pages for interactive paging.
    await act(async () => {
      fireEvent(screen.getByTestId('calendar-month-swipe-area'), 'layout', {
        nativeEvent: { layout: { width: 320, height: 260 } },
      });
    });
    expect(screen.getByTestId('calendar-prev-month-page')).toBeTruthy();
    expect(screen.getByTestId('calendar-next-month-page')).toBeTruthy();

    // At the current month (December 2026), swiping left or tapping next must NOT advance into the future.
    await act(async () => {
      fireUpdate(-120);
      getPanConfig().onDeactivate?.({ translationX: -120, velocityX: -300, canceled: false } as DeactivateEvent);
    });
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/desember 2026/i);

    await fireEvent.press(screen.getByTestId('calendar-next-month'));
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/desember 2026/i);

    // Short, slow drag below 25% of width (< 80px on 320px viewport) settles back without changing month.
    await act(async () => {
      fireUpdate(50);
      getPanConfig().onDeactivate?.({ translationX: 50, velocityX: 100, canceled: false } as DeactivateEvent);
    });
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/desember 2026/i);

    // Dragging right past 50% width previews November 2026 immediately before finger release (#402).
    await act(async () => {
      fireUpdate(180);
    });
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/november 2026/i);

    // Releasing commits November 2026 immediately with no timer delay.
    await act(async () => {
      getPanConfig().onDeactivate?.({ translationX: 180, velocityX: 300, canceled: false } as DeactivateEvent);
    });
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/november 2026/i);

    // Swipe left from November 2026 -> back to December 2026 immediately.
    await act(async () => {
      getPanConfig().onDeactivate?.({ translationX: -100, velocityX: -300, canceled: false } as DeactivateEvent);
    });
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/desember 2026/i);

    // Arrow buttons still work back and forth up to the current month.
    await fireEvent.press(screen.getByTestId('calendar-prev-month'));
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/november 2026/i);
    await fireEvent.press(screen.getByTestId('calendar-next-month'));
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/desember 2026/i);
  });

  async function renderSwipeableCalendar() {
    const panMock = GestureHandler.usePanGesture as jest.Mock;
    panMock.mockClear();
    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <CalendarScreen deps={deps} today={new Date(2026, 11, 12, 12, 0, 0)} />
        </PreferencesProvider>
      </I18nextProvider>,
    );
    await act(async () => {
      fireEvent(screen.getByTestId('calendar-month-swipe-area'), 'layout', {
        nativeEvent: { layout: { width: 320, height: 260 } },
      });
    });
    const config = () => pagerConfig(panMock);
    return {
      release: (translationX: number, velocityX = 0, canceled = false) =>
        config().onDeactivate({ translationX, velocityX, canceled }),
      drag: (translationX: number) => config().onUpdate({ translationX }),
    };
  }

  const title = () => screen.getByTestId('calendar-month-title').props.children;

  test('Given a selected day, when a month swipe is aborted, then the day and the month are kept', async () => {
    logWorkoutOn(2026, 11, 7, 'Mandagspush');
    const pan = await renderSwipeableCalendar();
    await fireEvent.press(screen.getByTestId('calendar-day-7'));

    // Released below the threshold, after the title had previewed November.
    await act(async () => pan.drag(180));
    await act(async () => pan.release(30));
    expect(title()).toMatch(/desember 2026/i);
    expect(screen.getByText('Mandagspush')).toBeTruthy();

    // Cancelled by the system, and a swipe towards the future.
    await act(async () => pan.release(200, 900, true));
    await act(async () => pan.release(-200, -900));
    expect(title()).toMatch(/desember 2026/i);
    expect(screen.getByText('Mandagspush')).toBeTruthy();
  });

  test('Given swipes faster than the screen updates, when they are all handled, then the month is right and the title matches the grid', async () => {
    const queued: (() => void)[] = [];
    // The worklets capture scheduleOnRN when the screen renders, so hold it back from the start.
    const spy = jest
      .spyOn(jest.requireMock<typeof import('react-native-worklets')>('react-native-worklets'), 'scheduleOnRN')
      .mockImplementation((fn, ...args) => {
        queued.push(() => (fn as (...a: unknown[]) => void)(...args));
      });
    const pan = await renderSwipeableCalendar();

    // Two swipes back before the first one has reached React, then a third after it has.
    pan.release(200);
    pan.release(200);
    await act(async () => queued.shift()!());
    pan.release(200);
    await act(async () => queued.splice(0).forEach((run) => run()));
    spy.mockRestore();

    expect(title()).toMatch(/september 2026/i);
    // September has 30 days.
    expect(screen.getByTestId('calendar-day-30')).toBeTruthy();
    expect(screen.queryByTestId('calendar-day-31')).toBeNull();
  });

  test('Given the month view, when paging between months with 4, 5 and 6 week rows, then the grid keeps the same height and the stats card stays put', async () => {
    // 2021: May has 6 week rows, Apr and Mar 5, Feb 4 (starts Monday, 28 days).
    const store = createPreferencesStore(memoryStore());
    await render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={store}>
          <CalendarScreen deps={deps} today={new Date(2021, 4, 15, 12, 0, 0)} />
        </PreferencesProvider>
      </I18nextProvider>,
    );
    const viewportHeight = () =>
      StyleSheet.flatten(screen.getByTestId('calendar-month-swipe-area').props.style).height;
    const sixRowsHeight = viewportHeight();
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/mai 2021/i);

    await fireEvent.press(screen.getByTestId('calendar-prev-month')); // April 2021: 5 rows
    expect(viewportHeight()).toBe(sixRowsHeight);
    await fireEvent.press(screen.getByTestId('calendar-prev-month')); // March 2021: 5 rows
    expect(viewportHeight()).toBe(sixRowsHeight);
    await fireEvent.press(screen.getByTestId('calendar-prev-month')); // February 2021: 4 rows
    expect(screen.getByTestId('calendar-month-title').props.children).toMatch(/februar 2021/i);
    expect(viewportHeight()).toBe(sixRowsHeight);
  });

  describe('#258 months that have not come yet', () => {
    const open = async (today: Date) => {
      await render(
        <I18nextProvider i18n={i18n}>
          <PreferencesProvider store={createPreferencesStore(memoryStore())}>
            <CalendarScreen deps={deps} today={today} />
          </PreferencesProvider>
        </I18nextProvider>,
      );
    };
    const title = () => screen.getByTestId('calendar-month-title').props.children as string;
    const zoomTo = (name: string) => fireEvent.press(screen.getByRole('radio', { name }));
    const expectJanuary2027 = () => {
      expect(title()).toBe('Januar 2027');
      expect(screen.getByLabelText('31 Januar 2027, Trent')).toBeTruthy(); // The open month's own grid, not June's 30 days.
    };

    test('Given January 2027, when I press June 2027 in the year view, then no future month opens and title, grid and stats show January', async () => {
      logWorkoutOn(2027, 0, 31, 'Januarøkt', 100, 5);
      await open(new Date(2027, 0, 31, 20, 0, 0));
      await zoomTo('År');
      await fireEvent.press(screen.getByTestId('calendar-mini-month-5'));

      expectJanuary2027();
      expect(within(screen.getByTestId('calendar-stats-card')).getByText('500 kg')).toBeTruthy();
    });

    test('Given December 2026 is open in January 2027, when I step to 2027 and back to the month view, then January 2027 is shown', async () => {
      logWorkoutOn(2027, 0, 31, 'Januarøkt', 100, 5);
      await open(new Date(2027, 0, 31, 20, 0, 0));
      await fireEvent.press(screen.getByTestId('calendar-prev-month'));
      expect(title()).toBe('Desember 2026');
      await zoomTo('År');
      await fireEvent.press(screen.getByTestId('calendar-next-year'));
      await zoomTo('Måned');

      expectJanuary2027();
    });

    test('Given December 2026 is open in January 2027, when I pick 2027 in the multi-year view, then January 2027 is shown', async () => {
      logWorkoutOn(2027, 0, 31, 'Januarøkt', 100, 5);
      await open(new Date(2027, 0, 31, 20, 0, 0));
      await fireEvent.press(screen.getByTestId('calendar-prev-month'));
      await zoomTo('Flere');
      await fireEvent.press(screen.getByTestId('calendar-multi-year-2027'));
      await zoomTo('Måned');

      expectJanuary2027();
    });
  });

  test('Given CalendarScreen stays open across New Year midnight without backgrounding, when local midnight passes, then the next month unlocks', async () => {
    clock = new Date(2026, 11, 31, 23, 58, 0);
    jest.useFakeTimers();
    try {
      await render(
        <I18nextProvider i18n={i18n}>
          <PreferencesProvider store={createPreferencesStore(memoryStore())}>
            <CalendarScreen deps={deps} />
          </PreferencesProvider>
        </I18nextProvider>,
      );

      expect(screen.getByTestId('calendar-month-title').props.children).toBe('Desember 2026');
      expect(screen.getByTestId('calendar-next-month').props.accessibilityState?.disabled).toBe(true);

      clock = new Date(2027, 0, 1, 0, 0, 2);
      await act(async () => {
        jest.advanceTimersByTime(3 * 60 * 1000);
      });

      expect(screen.getByTestId('calendar-next-month').props.accessibilityState?.disabled).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});
