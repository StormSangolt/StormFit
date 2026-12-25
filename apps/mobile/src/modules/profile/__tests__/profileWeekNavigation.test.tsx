import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import * as GestureHandler from 'react-native-gesture-handler';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { resetNavigationGuard } from '@/lib/navigation';
import { formatWeekRange, loadWeekSummary, ProfileScreen } from '@/modules/profile';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
  type WorkoutView,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';

jest.mock('@/modules/auth', () => ({
  useAuth: () => ({
    session: { user: { id: '00000000-0000-4000-8000-000000000001', email: 'test@example.com' } },
    offline: false,
  }),
  signOut: jest.fn(),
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

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('Profile week navigation (#324 / #287)', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;

  // Wednesday Dec 16, 2026 -> current week is Mon Dec 14..Sun Dec 20; previous week is Mon Dec 7..Sun Dec 13.
  const TODAY = new Date(2026, 11, 16, 12, 0, 0);

  beforeEach(async () => {
    resetNavigationGuard();
    db = await createTestDb();
    clock = TODAY;
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
  });

  function logWorkoutOn(startedAt: Date, weightKg: number, reps: number, durationMin: number): WorkoutView {
    clock = startedAt;
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [SQUAT]);
    const exId = getWorkoutView(db, id)!.exercises[0]!.id;
    updateSet(deps, addSet(deps, exId), { weightKg, reps }, true);
    clock = new Date(startedAt.getTime() + durationMin * 60 * 1000);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
    clock = TODAY;
    return getWorkoutView(db, id)!;
  }

  test('Given workouts across two weeks, when loadWeekSummary is called for a previous week, then only that week is summarized', () => {
    logWorkoutOn(new Date(2026, 11, 9, 17, 0), 100, 5, 45); // Wed Dec 9
    logWorkoutOn(new Date(2026, 11, 15, 17, 0), 120, 5, 60); // Tue Dec 15

    const prev = loadWeekSummary(db, USER, new Date(2026, 11, 9, 12, 0));
    expect(prev.workoutCount).toBe(1);
    expect(prev.totalDurationS).toBe(45 * 60);
    expect(prev.totalVolumeKg).toBe(500);
    expect(prev.workingSets).toBe(1);
    expect(prev.days.map((d) => d.dayNumber)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    expect(prev.days.filter((d) => d.trained).map((d) => d.dayNumber)).toEqual([9]);

    expect(formatWeekRange(new Date(2026, 11, 7), 'nb')).toBe('7.–13. des');
    expect(formatWeekRange(new Date(2026, 10, 30), 'nb')).toBe('30. nov–6. des');
    expect(formatWeekRange(new Date(2026, 11, 7), 'en')).toBe('7–13 Dec');
  });

  test('Given the week card on Profile, when tapping prev and next arrows, then past weeks show their date range and stats, empty weeks show zeros, and top KPIs and streak stay unchanged', async () => {
    // 2 workouts this week (Dec 14, Dec 15), 1 workout last week (Dec 9), 0 workouts two weeks ago.
    logWorkoutOn(new Date(2026, 11, 9, 17, 0), 100, 5, 45);
    logWorkoutOn(new Date(2026, 11, 14, 17, 0), 120, 5, 30);
    logWorkoutOn(new Date(2026, 11, 15, 17, 0), 120, 5, 30);

    await render(
      <I18nextProvider i18n={i18n}>
        <ProfileScreen deps={deps} today={TODAY} />
      </I18nextProvider>,
    );

    const kpi = () => within(screen.getByTestId('profile-kpi-row'));
    const stats = () => within(screen.getByTestId('profile-week-stats'));

    expect(screen.getByTestId('profile-week-title').props.children).toBe('14.–20. des');
    expect(screen.getByTestId('profile-week-next').props.accessibilityState).toEqual({ disabled: true });
    expect(kpi().getByText('3')).toBeTruthy(); // total workouts
    expect(kpi().getByText('2')).toBeTruthy(); // this week KPI
    expect(kpi().getByText('2 uker')).toBeTruthy(); // streak
    expect(stats().getByText('2 økter')).toBeTruthy();

    // Go back 1 week -> Dec 7..13.
    await fireEvent.press(screen.getByTestId('profile-week-prev'));
    expect(screen.getByTestId('profile-week-title').props.children).toBe('7.–13. des');
    expect(screen.getByTestId('profile-week-next').props.accessibilityState).toEqual({ disabled: false });
    expect(stats().getByText('1 økt')).toBeTruthy();
    expect(stats().getByText('45 min')).toBeTruthy();
    expect(stats().getByText('500 kg')).toBeTruthy();
    expect(stats().getByText('1 sett')).toBeTruthy();
    // Top KPI row and streak must remain unchanged.
    expect(kpi().getByText('2')).toBeTruthy();
    expect(kpi().getByText('2 uker')).toBeTruthy();

    // Go back another week -> empty week (Nov 30..Dec 6) shows zeros without error.
    await fireEvent.press(screen.getByTestId('profile-week-prev'));
    expect(screen.getByTestId('profile-week-title').props.children).toBe('30. nov–6. des');
    expect(stats().getByText('0 økter')).toBeTruthy();
    expect(stats().getByText('0 min')).toBeTruthy();
    expect(stats().getByText('0 kg')).toBeTruthy();
    expect(stats().getByText('0 sett')).toBeTruthy();

    // Navigate forward twice back to current week; next button disables again.
    await fireEvent.press(screen.getByTestId('profile-week-next'));
    expect(screen.getByTestId('profile-week-title').props.children).toBe('7.–13. des');
    await fireEvent.press(screen.getByTestId('profile-week-next'));
    expect(screen.getByTestId('profile-week-title').props.children).toBe('14.–20. des');
    expect(screen.getByTestId('profile-week-next').props.accessibilityState).toEqual({ disabled: true });
    expect(stats().getByText('2 økter')).toBeTruthy();
  });

  test('Given the week card on Profile, when tapping prev twice in the same render, then it steps back two weeks', async () => {
    await render(
      <I18nextProvider i18n={i18n}>
        <ProfileScreen deps={deps} today={TODAY} />
      </I18nextProvider>,
    );

    const prev = screen.getByTestId('profile-week-prev');
    await act(async () => {
      fireEvent.press(prev);
      fireEvent.press(prev);
    });

    expect(screen.getByTestId('profile-week-title').props.children).toBe('30. nov–6. des');
  });

  test.each([
    ['nb', 'Denne uka', '7.–13. des'],
    ['en', 'This week', '7–13 Dec'],
  ])('Given a past week in %s, when reading the week card label, then it names the date range, not «this week»', async (lng, thisWeek, range) => {
    await i18n.changeLanguage(lng);
    try {
      await render(
        <I18nextProvider i18n={i18n}>
          <ProfileScreen deps={deps} today={TODAY} />
        </I18nextProvider>,
      );
      expect(screen.getByTestId('profile-week-card').props.accessibilityLabel).toContain(thisWeek);

      await fireEvent.press(screen.getByTestId('profile-week-prev'));
      const label = screen.getByTestId('profile-week-card').props.accessibilityLabel as string;
      expect(label.startsWith(`${range},`)).toBe(true);
      expect(label).not.toContain(thisWeek);
    } finally {
      await i18n.changeLanguage('nb');
    }
  });

  test('Given the week card on Profile, when swiping left or right, then weeks change smoothly, future weeks are blocked, vertical scroll yields via failOffsetY, and swipe does not open Calendar', async () => {
    logWorkoutOn(new Date(2026, 11, 9, 17, 0), 100, 5, 45);
    logWorkoutOn(new Date(2026, 11, 14, 17, 0), 120, 5, 30);
    logWorkoutOn(new Date(2026, 11, 15, 17, 0), 120, 5, 30);

    const pushSpy = jest.spyOn(router, 'push').mockImplementation(jest.fn());
    const panMock = GestureHandler.usePanGesture as jest.Mock;
    panMock.mockClear();

    try {
      await render(
        <I18nextProvider i18n={i18n}>
          <ProfileScreen deps={deps} today={TODAY} />
        </I18nextProvider>,
      );

      type PanCfg = NonNullable<Parameters<typeof GestureHandler.usePanGesture>[0]>;
      type UpdateCallback = Extract<PanCfg['onUpdate'], (...args: never[]) => unknown>;
      type UpdateEvent = Parameters<UpdateCallback>[0];
      type DeactivateEvent = Parameters<NonNullable<PanCfg['onDeactivate']>>[0];
      const getPanConfig = (): PanCfg => panMock.mock.calls[panMock.mock.calls.length - 1]![0] as PanCfg;
      const fireUpdate = (translationX: number) => {
        const onUpdate = getPanConfig().onUpdate;
        if (typeof onUpdate === 'function') onUpdate({ translationX } as UpdateEvent);
      };

      expect(getPanConfig().activeOffsetX).toEqual([-12, 12]);
      expect(getPanConfig().failOffsetY).toEqual([-15, 15]);

      // Tapping the card normally opens Calendar.
      await fireEvent.press(screen.getByTestId('profile-week-card'));
      expect(pushSpy).toHaveBeenCalledTimes(1);
      expect(pushSpy).toHaveBeenCalledWith('/calendar');
      pushSpy.mockClear();

      // Measuring the viewport renders the previous week page, but no future next page at weekOffset 0.
      await act(async () => {
        fireEvent(screen.getByTestId('profile-week-swipe-area'), 'layout', {
          nativeEvent: { layout: { width: 320, height: 110 } },
        });
      });
      expect(screen.getByTestId('profile-week-prev-page')).toBeTruthy();
      expect(screen.queryByTestId('profile-week-next-page')).toBeNull();

      // Swiping left at the current week must NOT advance into the future.
      await act(async () => {
        fireUpdate(-120);
        getPanConfig().onDeactivate?.({ translationX: -120, velocityX: -300, canceled: false } as DeactivateEvent);
      });
      expect(screen.getByTestId('profile-week-title').props.children).toBe('14.–20. des');

      // A short, slow drag below 25% of card width (< 80px on 320px card) settles back without flipping.
      await act(async () => {
        fireUpdate(50);
        getPanConfig().onDeactivate?.({ translationX: 50, velocityX: 100, canceled: false } as DeactivateEvent);
      });
      expect(screen.getByTestId('profile-week-title').props.children).toBe('14.–20. des');

      // Dragging right past 50% width previews previous week heading immediately before release.
      await act(async () => {
        fireUpdate(180);
      });
      expect(screen.getByTestId('profile-week-title').props.children).toBe('7.–13. des');

      // Releasing commits previous week, renders next-week page, and suppresses an immediate accidental press.
      await act(async () => {
        getPanConfig().onDeactivate?.({ translationX: 180, velocityX: 300, canceled: false } as DeactivateEvent);
      });
      expect(screen.getByTestId('profile-week-title').props.children).toBe('7.–13. des');
      expect(screen.getByTestId('profile-week-next-page')).toBeTruthy();
      expect(within(screen.getByTestId('profile-week-stats')).getByText('1 økt')).toBeTruthy();

      await fireEvent.press(screen.getByTestId('profile-week-card'));
      expect(pushSpy).not.toHaveBeenCalled();

      // Swiping left past 25% width (or with a brisk flick) returns to current week.
      await act(async () => {
        getPanConfig().onDeactivate?.({ translationX: -100, velocityX: -300, canceled: false } as DeactivateEvent);
      });
      expect(screen.getByTestId('profile-week-title').props.children).toBe('14.–20. des');
      expect(screen.queryByTestId('profile-week-next-page')).toBeNull();
      expect(within(screen.getByTestId('profile-week-stats')).getByText('2 økter')).toBeTruthy();
    } finally {
      pushSpy.mockRestore();
    }
  });

  const renderProfile = () =>
    render(
      <I18nextProvider i18n={i18n}>
        <ProfileScreen deps={deps} today={TODAY} />
      </I18nextProvider>,
    );
  const pressEvent = { stopPropagation: () => undefined };

  test('Given a day with one workout, when tapping the day, then that workout opens', async () => {
    const workout = logWorkoutOn(new Date(2026, 11, 14, 17, 0), 100, 5, 45);
    const pushSpy = jest.spyOn(router, 'push').mockImplementation(jest.fn());
    try {
      await renderProfile();
      await fireEvent.press(screen.getByTestId('profile-week-day-14'), pressEvent);
      expect(pushSpy.mock.calls).toEqual([[{ pathname: '/workout/[id]', params: { id: workout.id } }]]);
    } finally {
      pushSpy.mockRestore();
    }
  });

  test('Given a day with two workouts, when tapping the day, then Calendar opens on that date', async () => {
    logWorkoutOn(new Date(2026, 11, 15, 9, 0), 100, 5, 45);
    logWorkoutOn(new Date(2026, 11, 15, 17, 0), 100, 5, 45);
    const pushSpy = jest.spyOn(router, 'push').mockImplementation(jest.fn());
    try {
      await renderProfile();
      await fireEvent.press(screen.getByTestId('profile-week-day-15'), pressEvent);
      expect(pushSpy.mock.calls).toEqual([[{ pathname: '/calendar', params: { date: '2026-12-15' } }]]);
    } finally {
      pushSpy.mockRestore();
    }
  });

  test('Given the week strip, when a day has no workout, then it has no tap target of its own', async () => {
    logWorkoutOn(new Date(2026, 11, 14, 17, 0), 100, 5, 45);
    await renderProfile();
    expect(screen.queryByTestId('profile-week-day-15')).toBeNull();
  });

  test('Given a swipe on the week card, when a trained day is released right after, then nothing opens', async () => {
    logWorkoutOn(new Date(2026, 11, 14, 17, 0), 100, 5, 45);
    const pushSpy = jest.spyOn(router, 'push').mockImplementation(jest.fn());
    const panMock = GestureHandler.usePanGesture as jest.Mock;
    panMock.mockClear();
    try {
      await renderProfile();
      const config = panMock.mock.calls[panMock.mock.calls.length - 1]![0] as NonNullable<
        Parameters<typeof GestureHandler.usePanGesture>[0]
      >;
      await act(async () => {
        config.onDeactivate?.({ translationX: 40, velocityX: 0, canceled: false } as Parameters<
          NonNullable<typeof config.onDeactivate>
        >[0]);
      });
      await fireEvent.press(screen.getByTestId('profile-week-day-14'), pressEvent);
      expect(pushSpy).not.toHaveBeenCalled();
    } finally {
      pushSpy.mockRestore();
    }
  });
});
