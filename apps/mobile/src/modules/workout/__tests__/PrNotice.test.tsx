import { act, render, screen } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import * as Reanimated from 'react-native-reanimated';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { ok } from '@/lib/result';
import { resolveTheme } from '@/lib/theme';
import { EMPTY_EXERCISE_ARTWORK } from '@/modules/exercises';

import { ActiveWorkoutScreen } from '../ActiveWorkoutScreen';
import { CONFETTI_PIECES, prCelebrationPalette } from '../prCelebration';
import { PR_NOTICE_MS, PrNotice, type PrNoticeData } from '../PrNotice';
import { createRestTimer } from '../restTimer';
import type { WorkoutView } from '../storage';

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
    setItemSync: (k, v) => void map.set(k, v),
  };
}

async function renderWithProviders(ui: React.ReactElement, prefs: Record<string, string> = {}) {
  const store = createPreferencesStore(memoryStore(prefs));
  const result = await render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={store}>{ui}</PreferencesProvider>
    </I18nextProvider>,
  );
  return {
    ...result,
    rerenderWithProviders: (nextUi: React.ReactElement) =>
      result.rerender(
        <I18nextProvider i18n={i18n}>
          <PreferencesProvider store={store}>{nextUi}</PreferencesProvider>
        </I18nextProvider>,
      ),
  };
}

const BENCH_PR: PrNoticeData = {
  setId: '00000000-0000-4000-8000-000000000201',
  exerciseName: 'Benkpress',
  weightKg: 110,
  reps: 8,
};

const SQUAT_PR: PrNoticeData = {
  setId: '00000000-0000-4000-8000-000000000202',
  exerciseName: 'Knebøy',
  weightKg: 140,
  reps: 5,
};

const MINIMAL_WORKOUT: WorkoutView = {
  id: '00000000-0000-4000-8000-000000000301',
  userId: '00000000-0000-4000-8000-000000000001',
  title: 'Økt',
  startedAt: new Date('2026-12-21T10:00:00.000Z'),
  endedAt: null,
  visibility: 'private',
  routineId: null,
  notes: null,
  exercises: [
    {
      id: '00000000-0000-4000-8000-000000000302',
      exerciseId: '00000000-0000-4000-8000-000000000303',
      name: 'Benkpress',
      type: 'weight_reps',
      artwork: EMPTY_EXERCISE_ARTWORK,
      defaultRestSec: 90,
      position: 0,
      notes: null,
      sets: [
        {
          id: BENCH_PR.setId,
          position: 0,
          setKind: 'normal',
          weightKg: 110,
          reps: 8,
          durationS: null,
          distanceM: null,
          completedAt: new Date('2026-12-21T10:15:00.000Z'),
        },
      ],
    },
  ],
};

describe('144 animated PR celebration notice', () => {
  const announceSpy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(jest.fn());
  const reducedMotionMock = Reanimated.useReducedMotion as jest.Mock;
  const withSpringMock = Reanimated.withSpring as jest.Mock;
  const hapticMock = Haptics.notificationAsync as jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    reducedMotionMock.mockReturnValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test.each([
    ['most_reps_at_weight', undefined, 'Flest reps på 110 kg! Benkpress: 110 kg × 8'],
    ['best_e1rm', 139.3, 'Ny beste 1RM: 139,3 kg! Benkpress: 110 kg × 8'],
  ] as const)('Given a %s record, when PrNotice renders, then it names the record', async (kind, e1rmKg, message) => {
    await renderWithProviders(<PrNotice notice={{ ...BENCH_PR, kind, e1rmKg }} onDismiss={jest.fn()} />);
    expect(screen.getByText(message)).toBeTruthy();
  });

  test('Given a new PR set, when PrNotice renders, then it keeps screen-reader text, shows big exercise and result with trophy, glint, 12-16 confetti, one success haptic and dismisses after 3.5 s', async () => {
    const onDismiss = jest.fn();
    await renderWithProviders(<PrNotice notice={BENCH_PR} onDismiss={onDismiss} />);

    const card = screen.getByTestId('pr-notice');
    expect(card.props.accessibilityRole).toBe('alert');
    expect(card.props.accessibilityLabel).toBe('Ny personlig rekord! Benkpress: 110 kg × 8');
    expect(announceSpy).toHaveBeenCalledTimes(1);
    expect(announceSpy).toHaveBeenCalledWith('Ny personlig rekord! Benkpress: 110 kg × 8');
    expect(screen.getByText('Ny personlig rekord! Benkpress: 110 kg × 8')).toBeTruthy();

    expect(screen.getByTestId('pr-notice-exercise')).toHaveTextContent('Benkpress');
    expect(screen.getByTestId('pr-notice-result')).toHaveTextContent('110 kg × 8');
    expect(screen.getByTestId('pr-trophy-icon')).toBeTruthy();
    expect(screen.getByTestId('pr-trophy-glint')).toBeTruthy();
    expect(screen.getByTestId('pr-confetti')).toBeTruthy();
    expect(CONFETTI_PIECES.length).toBeGreaterThanOrEqual(12);
    expect(CONFETTI_PIECES.length).toBeLessThanOrEqual(16);
    for (const piece of CONFETTI_PIECES) {
      expect(screen.getByTestId(`pr-confetti-piece-${piece.id}`)).toBeTruthy();
    }

    expect(withSpringMock).toHaveBeenCalled();
    expect(hapticMock).toHaveBeenCalledTimes(1);
    expect(hapticMock).toHaveBeenCalledWith(Haptics.NotificationFeedbackType.Success);

    await act(() => {
      jest.advanceTimersByTime(PR_NOTICE_MS - 1);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    await act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  test('Given an active workout with a PR notice, when rendered, then the notice never blocks taps (pointerEvents="none") and floats as an absolute overlay without shifting workout content', async () => {
    const restTimer = createRestTimer({
      now: () => new Date('2026-12-21T10:15:00.000Z'),
      alarm: { schedule: jest.fn(), cancel: jest.fn() },
    });
    await renderWithProviders(
      <ActiveWorkoutScreen
        workout={MINIMAL_WORKOUT}
        previousSets={new Map()}
        restByExercise={{}}
        restTimer={restTimer}
        prNotice={BENCH_PR}
        onDismissPrNotice={jest.fn()}
        onAddExercises={jest.fn()}
        onChangeSet={() => ok()}
        onAddSet={() => ok()}
        onDeleteSet={() => null}
        onRestoreSet={() => ok()}
        onSetRest={jest.fn()}
        onMoveExercise={jest.fn()}
        onFinish={() => ok()}
        onDiscard={jest.fn()}
        onMinimize={jest.fn()}
      />,
    );

    const overlay = screen.getByTestId('pr-notice-overlay');
    expect(overlay.props.pointerEvents).toBe('none');
    expect(StyleSheet.flatten(overlay.props.style)).toMatchObject({
      position: 'absolute',
      left: 0,
      right: 0,
    });
    expect(screen.getByTestId('pr-notice').props.pointerEvents).toBe('none');
  });

  test('Given reduce motion is enabled, when PrNotice renders, then it shows the card and trophy without spring bounce, glint or confetti', async () => {
    reducedMotionMock.mockReturnValue(true);
    const onDismiss = jest.fn();

    await renderWithProviders(<PrNotice notice={BENCH_PR} onDismiss={onDismiss} />);

    expect(screen.getByTestId('pr-notice')).toBeTruthy();
    expect(screen.getByTestId('pr-trophy-icon')).toBeTruthy();
    expect(screen.getByTestId('pr-notice-exercise')).toHaveTextContent('Benkpress');
    expect(screen.getByTestId('pr-notice-result')).toHaveTextContent('110 kg × 8');
    expect(screen.queryByTestId('pr-trophy-glint')).toBeNull();
    expect(screen.queryByTestId('pr-confetti')).toBeNull();
    expect(withSpringMock).not.toHaveBeenCalled();

    await act(() => {
      jest.advanceTimersByTime(PR_NOTICE_MS);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  test('Given a PR notice is already showing, when a new PR arrives before timeout, then the animation, haptic, announcement and timer restart with the new set', async () => {
    const onDismiss = jest.fn();
    const { rerenderWithProviders } = await renderWithProviders(<PrNotice notice={BENCH_PR} onDismiss={onDismiss} />);

    const springsAfterFirst = withSpringMock.mock.calls.length;
    expect(hapticMock).toHaveBeenCalledTimes(1);
    expect(announceSpy).toHaveBeenCalledTimes(1);

    await act(() => {
      jest.advanceTimersByTime(2000);
    });

    await rerenderWithProviders(<PrNotice notice={SQUAT_PR} onDismiss={onDismiss} />);

    expect(screen.getByTestId('pr-notice-exercise')).toHaveTextContent('Knebøy');
    expect(screen.getByTestId('pr-notice-result')).toHaveTextContent('140 kg × 5');
    expect(withSpringMock.mock.calls.length).toBeGreaterThan(springsAfterFirst);
    expect(hapticMock).toHaveBeenCalledTimes(2);
    expect(announceSpy).toHaveBeenCalledTimes(2);
    expect(announceSpy).toHaveBeenLastCalledWith('Ny personlig rekord! Knebøy: 140 kg × 5');

    // Old timer (1500 ms remaining) must NOT dismiss the new PR.
    await act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(onDismiss).not.toHaveBeenCalled();

    // Full PR_NOTICE_MS from the second PR dismisses it.
    await act(() => {
      jest.advanceTimersByTime(1500);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  test('Given light and dark modes with a long exercise name on a narrow 360 dp screen, when PrNotice renders, then both use theme blues and truncate cleanly without overflow', async () => {
    const longNotice: PrNoticeData = {
      setId: '00000000-0000-4000-8000-000000000203',
      exerciseName: 'Skråbenkpress med manualer på justerbar benk med smalt grep',
      weightKg: 112.5,
      reps: 12,
    };

    const lightTheme = resolveTheme('light', 'light', 'blue');
    const darkTheme = resolveTheme('dark', 'dark', 'blue');
    const lightPalette = prCelebrationPalette('light', lightTheme.colors, lightTheme.heatSteps);
    const darkPalette = prCelebrationPalette('dark', darkTheme.colors, darkTheme.heatSteps);

    const lightView = await renderWithProviders(<PrNotice notice={longNotice} onDismiss={jest.fn()} />, {
      'settings.themeMode': 'light',
      'settings.accent': 'blue',
    });
    const lightCardStyle = StyleSheet.flatten(screen.getByTestId('pr-notice').props.style);
    expect(lightCardStyle.backgroundColor).toBe(lightPalette.cardBackground);

    const exerciseText = screen.getByTestId('pr-notice-exercise');
    expect(exerciseText.props.numberOfLines).toBe(1);
    expect(exerciseText.props.ellipsizeMode).toBe('tail');

    const resultText = screen.getByTestId('pr-notice-result');
    expect(resultText.props.numberOfLines).toBe(1);
    expect(resultText.props.adjustsFontSizeToFit).toBe(true);
    await lightView.unmount();

    await renderWithProviders(<PrNotice notice={longNotice} onDismiss={jest.fn()} />, {
      'settings.themeMode': 'dark',
      'settings.accent': 'blue',
    });
    const darkCardStyle = StyleSheet.flatten(screen.getByTestId('pr-notice').props.style);
    expect(darkCardStyle.backgroundColor).toBe(darkPalette.cardBackground);
    expect(darkPalette.cardBackground).not.toBe(lightPalette.cardBackground);
  });
});
