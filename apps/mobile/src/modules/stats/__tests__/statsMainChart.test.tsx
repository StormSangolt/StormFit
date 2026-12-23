import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { withTiming } from 'react-native-reanimated';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { NORMAL_MS } from '@/lib/ui';
import { StatsScreen } from '@/modules/stats';
import type { WorkoutView } from '@/modules/workout';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000001';
const TODAY = new Date(2026, 11, 15, 12, 0);

function memoryStore(): KeyValueStore {
  const map = new Map<string, string>();
  return {
    getItemSync: (k) => map.get(k) ?? null,
    setItemSync: (k, v) => {
      map.set(k, v);
    },
  };
}

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

function workout(id: string, startedAt: Date, sets: number): WorkoutView {
  return {
    id,
    userId: USER,
    routineId: null,
    title: null,
    notes: null,
    visibility: 'public',
    startedAt,
    endedAt: new Date(startedAt.getTime() + 60 * 60 * 1000),
    exercises: [
      {
        id: `${id}-e0`,
        exerciseId: BENCH,
        name: 'Bench Press (Barbell)',
        type: 'weight_reps',
        position: 0,
        notes: null,
        defaultRestSec: 90,
        artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
        sets: Array.from({ length: sets }, (_, i) => ({
          id: `${id}-s${i}`,
          position: i,
          setKind: 'normal' as const,
          weightKg: 100,
          reps: 5,
          durationS: null,
          distanceM: null,
          completedAt: startedAt,
        })),
      },
    ],
  };
}

const workouts = [
  workout('w1', new Date(2026, 9, 10, 17, 0), 2),
  workout('w2', new Date(2026, 10, 10, 17, 0), 4),
];

function wrap(ui: React.ReactElement, store = createPreferencesStore(memoryStore())) {
  return render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={store}>{ui}</PreferencesProvider>
    </I18nextProvider>,
  );
}

const inRange = (list: readonly WorkoutView[]) => (range: { from: Date; to: Date }) =>
  list.filter((w) => w.startedAt >= range.from && w.startedAt <= range.to);

const screenWith = (list: readonly WorkoutView[]) => (
  <StatsScreen
    records={[]}
    loadWorkouts={inRange(list)}
    earliestWorkout={list[0]?.startedAt ?? null}
    today={TODAY}
    onBack={jest.fn()}
    onOpenExercise={jest.fn()}
  />
);

describe('Statistikk hovedgraf (#45)', () => {
  test('Given workouts over several months, when I switch metric, then the graph shows that metric for the period', async () => {
    await wrap(screenWith(workouts));

    expect(screen.getByTestId('stats-main-chart')).toBeTruthy();
    // Volum is the default: 2 sets × 500 kg in Oct, 4 × 500 kg in Nov, 0 in Des.
    expect(screen.getAllByTestId('trend-chart-y-tick').map((n) => n.props.children).join(' ')).toMatch(/2\s000 kg/);

    await act(async () => fireEvent.press(screen.getByText('Sett')));
    const sets = screen.getAllByTestId('trend-chart-y-tick').map((n) => String(n.props.children));
    expect(sets).toContain('4');

    await act(async () => fireEvent.press(screen.getByText('Økter')));
    const sessions = screen.getAllByTestId('trend-chart-y-tick').map((n) => String(n.props.children));
    expect(sessions).toContain('1');
  });

  test('Given volume and Tid, when I switch metric, then sums are bars and Tid is a line (#114)', async () => {
    await wrap(screenWith(workouts));
    const layout = { nativeEvent: { layout: { width: 300, height: 180 } } };
    await act(async () => fireEvent(screen.getByTestId('trend-chart-plot'), 'layout', layout));
    expect(screen.getAllByTestId('trend-chart-bar').length).toBeGreaterThan(0);
    expect(screen.queryByTestId('trend-chart-line')).toBeNull();

    await act(async () => fireEvent.press(screen.getByText('Tid')));
    await act(async () => fireEvent(screen.getByTestId('trend-chart-plot'), 'layout', layout));

    expect(screen.queryByTestId('trend-chart-bar')).toBeNull();
    expect(screen.getByTestId('trend-chart-line')).toBeTruthy();
  });

  test('Given the graph, when I switch metric again mid-fade, then the new metric shows at once and Reanimated owns the fade (#214)', async () => {
    jest.mocked(withTiming).mockClear();
    await wrap(screenWith(workouts));

    await act(async () => fireEvent.press(screen.getByText('Sett')));
    await act(async () => fireEvent.press(screen.getByText('Økter')));

    expect(screen.getAllByTestId('trend-chart-y-tick').map((n) => String(n.props.children))).toContain('1');
    // No `reduceMotion` override: Reanimated then follows the phone's «reduce motion» and skips the fade.
    expect(jest.mocked(withTiming).mock.calls).toEqual([
      [1, { duration: NORMAL_MS }],
      [1, { duration: NORMAL_MS }],
    ]);
  });

  test('Given lbs as weight unit, when I view volume, then the graph is in lbs', async () => {
    const store = createPreferencesStore(memoryStore());
    store.set({ weightUnit: 'lbs' });
    await wrap(screenWith(workouts), store);

    // 3 mnd = 12 week bars from Mon 28 Sep; the week of 9 Nov (index 6) holds 4 sets × 500 kg = 2000 kg = 4409,2 lbs.
    const plot = screen.getByTestId('trend-chart-plot');
    await act(async () => fireEvent(plot, 'layout', { nativeEvent: { layout: { width: 300, height: 180 } } }));
    expect(screen.getAllByTestId('trend-chart-bar')).toHaveLength(12);
    await act(async () => fireEvent(plot, 'responderGrant', { nativeEvent: { locationX: 10 + (280 / 12) * 6.5 } }));

    expect(within(screen.getByTestId('trend-chart-callout')).getByText(/4\s409,2 lbs/)).toBeTruthy();
    // The axis top is a round number in lbs.
    expect(screen.getAllByTestId('trend-chart-y-tick').some((n) => /5\s000 lbs/.test(String(n.props.children)))).toBe(true);
  });

  test('Given one-hour workouts, when I choose Tid, then the graph shows minutes', async () => {
    await wrap(screenWith(workouts));

    await act(async () => fireEvent.press(screen.getByText('Tid')));
    expect(screen.getAllByTestId('trend-chart-y-tick').some((n) => /60 min/.test(String(n.props.children)))).toBe(true);
  });

  test('Given a custom period, when I apply it, then the graph covers that range', async () => {
    await wrap(screenWith(workouts));

    await act(async () => fireEvent.press(screen.getByTestId('period-picker-button')));
    await act(async () => fireEvent.press(screen.getByText('Egendefinert')));
    for (const id of ['period-picker-from', 'day-calendar-next', 'day-calendar-day-1']) {
      await act(async () => fireEvent.press(screen.getByTestId(id)));
    }
    await act(async () => fireEvent.press(screen.getByText('Bruk periode')));

    expect(screen.getByTestId('stats-main-chart')).toBeTruthy();
    expect(screen.getByTestId('trend-chart').props.accessibilityLabel).toMatch(/Trendgraf fra U44 til U51 med 8 punkter/);
  });

  test('Given no workouts, when I open Statistikk, then I see the empty state and no graph', async () => {
    await wrap(screenWith([]));

    expect(screen.getByTestId('stats-empty-state')).toBeTruthy();
    expect(screen.queryByTestId('stats-main-chart')).toBeNull();
  });

  test('Given the first read is still pending, when Statistikk opens, then no empty state is shown by mistake', async () => {
    await wrap(
      <StatsScreen records={undefined} today={TODAY} onBack={jest.fn()} onOpenExercise={jest.fn()} />,
    );

    expect(screen.queryByTestId('stats-empty-state')).toBeNull();
    expect(screen.getByText('Statistikk')).toBeTruthy();
  });
});
