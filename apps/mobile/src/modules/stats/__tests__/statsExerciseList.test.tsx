import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { type ExerciseListEntry, StatsScreen } from '@/modules/stats';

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
const RECORDS: ExerciseListEntry[] = [
  {
    exerciseId: ROW,
    name: 'Barbell Row',
    type: 'weight_reps',
    primaryMuscles: ['upper_back'],
    heaviestKg: 80,
    heaviestReps: 8,
    bestE1rmKg: 101.3,
    workouts: 2,
    mostReps: null,
    longestDurationS: null,
    heaviestLoadKg: null,
    longestDistanceM: null,
    leastAssistKg: null,
    leastAssistReps: null,
    lastPerformedAt: new Date(2026, 11, 10, 17, 0),
  },
  {
    exerciseId: BENCH,
    name: 'Bench Press (Barbell)',
    type: 'weight_reps',
    primaryMuscles: ['chest'],
    heaviestKg: 120,
    heaviestReps: 3,
    bestE1rmKg: 132,
    workouts: 4,
    mostReps: null,
    longestDurationS: null,
    heaviestLoadKg: null,
    longestDistanceM: null,
    leastAssistKg: null,
    leastAssistReps: null,
    lastPerformedAt: new Date(2026, 11, 5, 17, 0),
  },
  {
    exerciseId: SQUAT,
    name: 'Squat (Barbell)',
    type: 'weight_reps',
    primaryMuscles: ['quadriceps', 'glutes'],
    heaviestKg: 110,
    heaviestReps: 3,
    bestE1rmKg: 121,
    workouts: 7,
    mostReps: null,
    longestDurationS: null,
    heaviestLoadKg: null,
    longestDistanceM: null,
    leastAssistKg: null,
    leastAssistReps: null,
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

  test('Given squat with glutes as its second primary muscle, when I pick «Sete», then squat is listed (#126)', async () => {
    await wrap();

    await fireEvent.press(screen.getByText('Sete'));
    expect(shownNames()).toEqual(['Squat (Barbell)']);
  });
});

const PLANK = 'f0000000-0000-4000-8000-000000000004';
const PULL_UP = 'f0000000-0000-4000-8000-000000000005';
const ASSISTED = 'f0000000-0000-4000-8000-000000000006';
const NO_WEIGHT = {
  heaviestKg: null,
  heaviestReps: null,
  bestE1rmKg: null,
  mostReps: null,
  longestDurationS: null,
  heaviestLoadKg: null,
  longestDistanceM: null,
  leastAssistKg: null,
  leastAssistReps: null,
  workouts: 1,
  lastPerformedAt: new Date(2026, 11, 1, 17, 0),
};
const CARRY = 'f0000000-0000-4000-8000-000000000007';
const BODYWEIGHT: ExerciseListEntry[] = [
  { ...NO_WEIGHT, exerciseId: PULL_UP, name: 'Pull Up', type: 'reps_only', primaryMuscles: ['lats'], mostReps: 10 },
  { ...NO_WEIGHT, exerciseId: PLANK, name: 'Plank', type: 'duration', primaryMuscles: ['abdominals'], longestDurationS: 90 },
  {
    ...NO_WEIGHT,
    exerciseId: ASSISTED,
    name: 'Assisted Pull Up',
    type: 'bodyweight_assisted',
    primaryMuscles: ['lats'],
    mostReps: 8,
    leastAssistKg: 30,
    leastAssistReps: 6,
  },
  {
    ...NO_WEIGHT,
    exerciseId: CARRY,
    name: 'Farmers Walk',
    type: 'short_distance_weight',
    primaryMuscles: ['forearms'],
    heaviestLoadKg: 50,
    longestDistanceM: 30,
  },
];

describe('Statistikk: bodyweight, assisted and timed exercises in the list (#126)', () => {
  const wrapBodyweight = (store = memoryStore(), onOpenExercise = jest.fn(), onOpenExercisePage = jest.fn()) =>
    render(
      <I18nextProvider i18n={i18n}>
        <PreferencesProvider store={createPreferencesStore(store)}>
          <StatsScreen
            records={[...BODYWEIGHT, RECORDS[1]!]}
            onBack={jest.fn()}
            onOpenExercise={onOpenExercise}
            onOpenExercisePage={onOpenExercisePage}
          />
        </PreferencesProvider>
      </I18nextProvider>,
    );

  test('Given only planks and pull-ups logged, when I open Statistikk, then they are listed with longest time, most reps and least help, 1RM shows «–», and there is no empty state', async () => {
    await wrapBodyweight();

    expect(screen.queryByTestId('stats-empty-state')).toBeNull();
    expect(screen.getByText('Flest reps 10 · 1RM –')).toBeTruthy();
    expect(screen.getByText('Lengste tid 1:30 · 1RM –')).toBeTruthy();
    expect(screen.getByText('Minst hjelp 30 kg × 6 · 1RM –')).toBeTruthy();
    expect(screen.getByText('Tyngste 50 kg · 1RM –')).toBeTruthy();
    expect(screen.getByLabelText('Plank: Lengste tid 1:30')).toBeTruthy();
  });

  test('Given lbs as weight unit, when an assisted exercise is listed, then its help shows in lbs', async () => {
    await wrapBodyweight(memoryStore({ 'settings.weightUnit': 'lbs' }));

    // 30 kg = 66.1 lbs.
    expect(screen.getByText('Minst hjelp 66,1 lbs × 6 · 1RM –')).toBeTruthy();
  });

  test('Given bodyweight rows without 1RM, when I sort by «Høyest 1RM», then they keep name order', async () => {
    await wrapBodyweight();

    await fireEvent.press(screen.getByText('Høyest 1RM'));
    expect(
      screen.queryAllByText(/^(Pull Up|Plank|Assisted Pull Up|Farmers Walk)$/).map((n) => n.props.children as string),
    ).toEqual(['Assisted Pull Up', 'Farmers Walk', 'Plank', 'Pull Up']);
  });

  test('Given rows with and without weighted lifts, when I tap them, then a plank, pull-up or assisted row opens the exercise page and a weighted row opens its stats page', async () => {
    const openStats = jest.fn();
    const openPage = jest.fn();
    await wrapBodyweight(memoryStore(), openStats, openPage);

    for (const label of ['Plank: Lengste tid 1:30', 'Pull Up: Flest reps 10', 'Assisted Pull Up: Minst hjelp 30 kg × 6']) {
      await fireEvent.press(screen.getByLabelText(label));
    }
    expect(openPage.mock.calls).toEqual([[PLANK], [PULL_UP], [ASSISTED]]);
    expect(openStats).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('Bench Press (Barbell): tyngste 120 kg × 3, estimert 1RM 132 kilo'));
    expect(openStats).toHaveBeenCalledWith(BENCH);
    expect(openPage).toHaveBeenCalledTimes(3);
  });
});
