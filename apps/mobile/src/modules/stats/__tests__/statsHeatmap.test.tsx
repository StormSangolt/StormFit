import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { type RangeMuscleStats, StatsScreen } from '@/modules/stats';

const TODAY = new Date(2026, 11, 15, 12, 0);
const END_OF_MAY = new Date(2026, 4, 31, 12, 0);
const FIRST = new Date(2025, 5, 2, 9, 0);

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

const STATS: RangeMuscleStats = {
  counts: { chest: 6, triceps: 3, lats: 2, biceps: 1, abdominals: 0.5 },
  normalized: {},
  workingSets: 8,
  exercisesByMuscle: {
    chest: [
      { exerciseId: '00000000-0000-4000-8000-000000000001', name: 'Benkpress', role: 'primary', workingSets: 4, effectiveSets: 4 },
      { exerciseId: '00000000-0000-4000-8000-000000000002', name: 'Skråpress', role: 'primary', workingSets: 2, effectiveSets: 2 },
    ],
  },
};

function show(loadMuscleStats: (range: { from: Date; to: Date }) => RangeMuscleStats, today: Date = TODAY) {
  return render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(store)}>
        <StatsScreen
          records={[]}
          loadMuscleStats={loadMuscleStats}
          earliestWorkout={FIRST}
          today={today}
          onBack={jest.fn()}
          onOpenExercise={jest.fn()}
        />
      </PreferencesProvider>
    </I18nextProvider>,
  );
}

describe('Statistikk heatmap (#43)', () => {
  test('Given Statistikk, when it opens, then a Muskel-heatmap section with 7 dager | 30 dager | 3 mnd and the card is shown', async () => {
    await show(() => STATS);

    expect(screen.getByText('Muskel-heatmap')).toBeTruthy();
    expect(screen.getByText('7 dager')).toBeTruthy();
    expect(screen.getByText('30 dager')).toBeTruthy();
    expect(screen.getByText('3 mnd')).toBeTruthy();
    expect(screen.getByTestId('muscle-heatmap-card')).toBeTruthy();
    expect(screen.getByText('Primær = 1 · Sekundær = 0,5 sett (uten oppvarming)')).toBeTruthy();
  });

  test('Given sessions in the period, when the heatmap loads, then the most and least trained muscles are summarised', async () => {
    await show(() => STATS);

    expect(screen.getByTestId('stats-heatmap-summary')).toBeTruthy();
    expect(screen.getByText('Mest trent: Bryst, Triceps, Lats')).toBeTruthy();
    // Untrained muscles on the map rank lowest (0 sets), alphabetical by key on ties.
    expect(screen.getByText('Lite trent: Abduktorer, Adduktorer, Legger')).toBeTruthy();
  });

  test('Given muscles on the map with 0 sets, when the heatmap loads, then «Lite trent» lists untrained muscles and never one from «Mest trent» (#112)', async () => {
    const stats: RangeMuscleStats = { ...STATS, counts: { chest: 4, triceps: 2 } };
    await show(() => stats);

    expect(screen.getByText('Mest trent: Bryst, Triceps')).toBeTruthy();
    const least = screen.getByText(/^Lite trent:/);
    expect(least.props.children).not.toMatch(/Bryst|Triceps/);
    expect(screen.getByText('Lite trent: Mage, Abduktorer, Adduktorer')).toBeTruthy();
  });

  test('Given a muscle is tapped, when the map redraws, then that muscle is marked selected on the map (#113)', async () => {
    await show(() => STATS);
    expect(screen.getByTestId('muscle-part-front-chest').props.accessibilityLabel).toBe('Bryst');

    await act(async () => fireEvent.press(screen.getByTestId('muscle-part-front-chest')));

    expect(screen.getByTestId('muscle-part-front-chest').props.accessibilityLabel).toBe('Bryst, valgt');
    expect(screen.getByTestId('muscle-part-front-biceps').props.accessibilityLabel).toBe('Biceps');
  });

  test('Given 7 dager, when I pick it, then the loader is asked for the last 7 days ending today', async () => {
    const loader = jest.fn((_range: { from: Date; to: Date }) => STATS);
    await show(loader);
    loader.mockClear();

    await act(async () => fireEvent.press(screen.getByText('7 dager')));

    const range = loader.mock.calls[0]![0];
    expect(range.from).toEqual(new Date(2026, 11, 9, 0, 0, 0, 0));
    expect(range.to).toEqual(new Date(2026, 11, 15, 23, 59, 59, 999));
  });

  test('Given 3 mnd, when I pick it, then the loader is asked for this month and the two previous full months', async () => {
    const loader = jest.fn((_range: { from: Date; to: Date }) => STATS);
    await show(loader);
    loader.mockClear();

    await act(async () => fireEvent.press(screen.getByText('3 mnd')));

    expect(loader.mock.calls[0]![0].from).toEqual(new Date(2026, 9, 1, 0, 0, 0, 0));
  });

  test('Given 31 May, when I pick 3 mnd, then the period starts 1 Mar', async () => {
    const loader = jest.fn((_range: { from: Date; to: Date }) => STATS);
    await show(loader, END_OF_MAY);
    loader.mockClear();

    await act(async () => fireEvent.press(screen.getByText('3 mnd')));

    expect(loader.mock.calls[0]![0].from).toEqual(new Date(2026, 2, 1, 0, 0, 0, 0));
  });

  test('Given a selected muscle, when I change period, then the selection is cleared', async () => {
    await show(() => STATS);
    await act(async () => fireEvent.press(screen.getByTestId('muscle-part-front-chest')));
    expect(screen.getByTestId('stats-heatmap-exercises')).toBeTruthy();

    await act(async () => fireEvent.press(screen.getByText('7 dager')));

    expect(screen.queryByTestId('stats-heatmap-exercises')).toBeNull();
  });

  test('Given a muscle is tapped, when the map reacts, then the exercises that trained it are listed under the map', async () => {
    await show(() => STATS);
    expect(screen.queryByTestId('stats-heatmap-exercises')).toBeNull();

    await act(async () => fireEvent.press(screen.getByTestId('muscle-part-front-chest')));

    expect(screen.getByTestId('stats-heatmap-exercises')).toBeTruthy();
    expect(screen.getByText('Benkpress')).toBeTruthy();
    expect(screen.getByText('Skråpress')).toBeTruthy();
  });

  test('Given no sets in the period, when the heatmap loads, then it says so and shows no summary', async () => {
    await show(() => ({ counts: {}, normalized: {}, workingSets: 0, exercisesByMuscle: {} }));

    expect(within(screen.getByTestId('stats-heatmap')).getByText('Ingen sett i perioden')).toBeTruthy();
    expect(screen.queryByTestId('stats-heatmap-summary')).toBeNull();
  });
});
