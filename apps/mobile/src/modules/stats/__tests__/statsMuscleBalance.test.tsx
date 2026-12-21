import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { type MuscleCounts, type RangeMuscleStats, StatsScreen } from '@/modules/stats';

const TODAY = new Date(2026, 11, 15, 12, 0);

const store: KeyValueStore = { getItemSync: () => null, setItemSync: () => undefined };

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const FIRST = new Date(2025, 5, 2, 9, 0);

/** The balance reads `.counts` from the same loader the heatmap uses. */
function asStats(counts: MuscleCounts): RangeMuscleStats {
  return { counts, normalized: {}, workingSets: 0, exercisesByMuscle: {} };
}

function show(loadMuscleCounts: (range: { from: Date; to: Date }) => MuscleCounts, earliestWorkout: Date | null = FIRST) {
  const loadMuscleStats = (range: { from: Date; to: Date }) => asStats(loadMuscleCounts(range));
  return render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(store)}>
        <StatsScreen
          records={[]}
          loadMuscleStats={loadMuscleStats}
          earliestWorkout={earliestWorkout}
          loadWorkouts={() => []}
          today={TODAY}
          onBack={jest.fn()}
          onOpenExercise={jest.fn()}
        />
      </PreferencesProvider>
    </I18nextProvider>,
  );
}

describe('Statistikk muskelbalanse (#44)', () => {
  test('Given sets in this and the previous period, when I open Statistikk, then the card reads both periods and shows the push/pull split', async () => {
    const loader = jest.fn((range: { from: Date; to: Date }) =>
      range.to.getTime() >= new Date(2026, 11, 1).getTime()
        ? { chest: 6, lats: 2 }
        : { chest: 1, lats: 3 },
    );
    await show(loader);

    expect(screen.getByTestId('stats-muscle-balance')).toBeTruthy();
    expect(screen.queryByTestId('muscle-balance-empty')).toBeNull();
    // Selected period first, the previous one ends the day before it starts.
    const [current, previous] = [loader.mock.calls[0]![0], loader.mock.calls[1]![0]];
    expect(previous.to.getTime()).toBe(current.from.getTime() - 1);
    expect(screen.getByText('75 %')).toBeTruthy(); // push: chest 6 of 6+2
  });

  test('Given no sets, when I open Statistikk, then the card shows its empty state', async () => {
    await show(() => ({}));
    expect(screen.getByTestId('muscle-balance-empty')).toBeTruthy();
  });

  test('Given a new period, when I pick 1 month, then the loader is asked for that range', async () => {
    const loader = jest.fn((_range: { from: Date; to: Date }) => ({ chest: 1 }));
    await show(loader);
    loader.mockClear();

    await act(async () => fireEvent.press(screen.getByTestId('period-picker-button')));
    await act(async () => fireEvent.press(screen.getByText('1 mnd')));

    expect(loader.mock.calls[0]![0].from).toEqual(new Date(2026, 10, 18, 0, 0, 0, 0));
  });

  test('Given two years of history, when I pick Livstid, then the loader covers everything back to the first workout and no comparison is made', async () => {
    const loader = jest.fn((_range: { from: Date; to: Date }) => ({ chest: 1 }));
    await show(loader, new Date(2024, 8, 5, 9, 0));
    loader.mockClear();

    await act(async () => fireEvent.press(screen.getByTestId('period-picker-button')));
    await act(async () => fireEvent.press(screen.getByText('Livstid')));

    expect(loader).toHaveBeenCalledTimes(1);
    expect(loader.mock.calls[0]![0].from).toEqual(new Date(2024, 8, 5, 0, 0, 0, 0));
    expect(screen.queryByTestId('muscle-balance-previous')).toBeNull();
  });

  test('Given the graph and the muscle balance, when I open Statistikk, then they share one period picker', async () => {
    await show(() => ({ chest: 1 }));

    expect(screen.getAllByTestId('period-picker-button')).toHaveLength(1);
    expect(screen.getByTestId('stats-main-chart')).toBeTruthy();
    expect(screen.getByTestId('stats-muscle-balance')).toBeTruthy();
  });

  test('Given no finished workouts yet, when I open Statistikk, then the muscle balance is not read', async () => {
    const loader = jest.fn(() => ({ chest: 1 }));
    await show(loader, null);

    expect(loader).not.toHaveBeenCalled();
    expect(screen.queryByTestId('stats-muscle-balance')).toBeNull();
  });
});
