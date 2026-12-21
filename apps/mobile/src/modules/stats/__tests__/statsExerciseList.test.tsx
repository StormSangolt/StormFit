import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { type ExerciseRecord, StatsScreen } from '@/modules/stats';

const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';
const ROW = 'f0000000-0000-4000-8000-000000000003';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map(Object.entries(initial));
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

// Squat: most sessions. Bench: highest 1RM. Row: trained last.
const RECORDS: ExerciseRecord[] = [
  {
    exerciseId: ROW,
    name: 'Barbell Row',
    primaryMuscle: 'upper_back',
    heaviestKg: 80,
    heaviestReps: 8,
    bestE1rmKg: 101.3,
    workouts: 2,
    lastPerformedAt: new Date(2026, 11, 10, 17, 0),
  },
  {
    exerciseId: BENCH,
    name: 'Bench Press (Barbell)',
    primaryMuscle: 'chest',
    heaviestKg: 120,
    heaviestReps: 3,
    bestE1rmKg: 132,
    workouts: 4,
    lastPerformedAt: new Date(2026, 11, 5, 17, 0),
  },
  {
    exerciseId: SQUAT,
    name: 'Squat (Barbell)',
    primaryMuscle: 'quadriceps',
    heaviestKg: 110,
    heaviestReps: 3,
    bestE1rmKg: 121,
    workouts: 7,
    lastPerformedAt: new Date(2026, 11, 1, 17, 0),
  },
];

const NAMES = /^(Barbell Row|Bench Press \(Barbell\)|Squat \(Barbell\))$/;
const shownNames = () => screen.queryAllByText(NAMES).map((node) => node.props.children as string);

const wrap = (onOpenExercise = jest.fn(), store = memoryStore()) =>
  render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(store)}>
        <StatsScreen records={RECORDS} onBack={jest.fn()} onOpenExercise={onOpenExercise} />
      </PreferencesProvider>
    </I18nextProvider>,
  );

describe('Statistikk: exercise list with search, sort and filter (#49)', () => {
  test('Given trained exercises, when I open Statistikk, then they are listed last trained first with a search field, four sort options and a muscle filter', async () => {
    await wrap();

    expect(shownNames()).toEqual(['Barbell Row', 'Bench Press (Barbell)', 'Squat (Barbell)']);
    expect(screen.getByLabelText('Søk i øvelser')).toBeTruthy();
    for (const label of ['Sist trent', 'Flest økter', 'Høyest 1RM', 'A–Å']) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByTestId('stats-exercise-sort-recent').props.accessibilityState).toEqual({ selected: true });
    for (const label of ['Alle muskler', 'Bryst', 'Lår (forside)']) expect(screen.getByText(label)).toBeTruthy();
  });

  test('Given trained exercises, when I pick each sort option, then the list follows it', async () => {
    await wrap();

    await fireEvent.press(screen.getByText('Flest økter'));
    expect(shownNames()).toEqual(['Squat (Barbell)', 'Bench Press (Barbell)', 'Barbell Row']);

    await fireEvent.press(screen.getByText('Høyest 1RM'));
    expect(shownNames()).toEqual(['Bench Press (Barbell)', 'Squat (Barbell)', 'Barbell Row']);

    await fireEvent.press(screen.getByText('A–Å'));
    expect(shownNames()).toEqual(['Barbell Row', 'Bench Press (Barbell)', 'Squat (Barbell)']);
    expect(screen.getByTestId('stats-exercise-sort-name').props.accessibilityState).toEqual({ selected: true });
  });

  test('Given trained exercises, when I search, then only matching names are listed, and a search without hits says so', async () => {
    await wrap();

    await fireEvent.changeText(screen.getByLabelText('Søk i øvelser'), 'barbell');
    expect(shownNames()).toEqual(['Barbell Row', 'Bench Press (Barbell)', 'Squat (Barbell)']);

    await fireEvent.changeText(screen.getByLabelText('Søk i øvelser'), 'SQU');
    expect(shownNames()).toEqual(['Squat (Barbell)']);

    await fireEvent.changeText(screen.getByLabelText('Søk i øvelser'), 'deadlift');
    expect(shownNames()).toEqual([]);
    expect(screen.getByTestId('stats-exercise-no-matches')).toBeTruthy();
    expect(screen.queryByTestId('stats-empty-state')).toBeNull();
  });

  test('Given trained exercises, when I pick a muscle group, then only exercises with that primary muscle are listed, and «Alle muskler» brings all back', async () => {
    await wrap();

    await fireEvent.press(screen.getByText('Bryst'));
    expect(shownNames()).toEqual(['Bench Press (Barbell)']);

    await fireEvent.press(screen.getByText('Alle muskler'));
    expect(shownNames()).toHaveLength(3);
  });

  test('Given a filtered list, when I tap an exercise, then its exercise page opens', async () => {
    const open = jest.fn();
    await wrap(open);

    await fireEvent.changeText(screen.getByLabelText('Søk i øvelser'), 'bench');
    await fireEvent.press(screen.getByLabelText('Bench Press (Barbell): tyngste 120 kg × 3, estimert 1RM 132 kilo'));
    expect(open).toHaveBeenCalledWith(BENCH);
  });

  test('Given lbs as weight unit, when I open Statistikk, then the rows show lbs converted from stored kg', async () => {
    await wrap(jest.fn(), memoryStore({ 'settings.weightUnit': 'lbs' }));

    // 120 kg = 264.6 lbs; 132 kg = 291 lbs.
    expect(screen.getByText('Tyngste 264,6 lbs × 3 · 1RM ≈ 291 lbs')).toBeTruthy();
  });
});
