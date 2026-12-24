import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import type { ExerciseType } from '@/db/schema';
import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { ExerciseHistoryList, exerciseHistory } from '@/modules/stats';
import type { SetValues, WorkoutView } from '@/modules/workout';

const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000002';

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItemSync: (key) => map.get(key) ?? null,
    setItemSync: (key, value) => void map.set(key, value),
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

const wrap = (ui: React.ReactElement, prefs: Record<string, string> = {}) =>
  render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(memoryStore(prefs))}>{ui}</PreferencesProvider>
    </I18nextProvider>,
  );

function makeWorkout(
  id: string,
  startedAt: Date,
  exercises: {
    exerciseId: string;
    name: string;
    sets: { weightKg: number | null; reps: number | null; setKind?: 'normal' | 'warmup'; done?: boolean }[];
  }[],
): WorkoutView {
  return {
    id,
    userId: '00000000-0000-4000-8000-000000000001',
    routineId: null,
    title: null,
    notes: null,
    visibility: 'public',
    startedAt,
    endedAt: new Date(startedAt.getTime() + 50 * 60 * 1000),
    exercises: exercises.map((e, eIdx) => ({
      id: `${id}-e${eIdx}`,
      exerciseId: e.exerciseId,
      name: e.name,
      type: 'weight_reps',
      position: eIdx,
      notes: null,
      defaultRestSec: 90,
      artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
      sets: e.sets.map((s, sIdx) => ({
        id: `${id}-e${eIdx}-s${sIdx}`,
        position: sIdx,
        setKind: s.setKind ?? 'normal',
        weightKg: s.weightKg,
        reps: s.reps,
        durationS: null,
        distanceM: null,
        completedAt: s.done === false ? null : startedAt,
      })),
    })),
  };
}

describe('123 exercise history', () => {
  test('Given finished workouts with Squat, when exerciseHistory is called, then one row per workout is returned newest first with date and non-warmup sets', () => {
    const older = makeWorkout('w1', new Date(2026, 10, 20, 17, 0), [
      {
        exerciseId: SQUAT,
        name: 'Squat (Barbell)',
        sets: [
          { weightKg: 60, reps: 10, setKind: 'warmup' },
          { weightKg: 100, reps: 5 },
          { weightKg: 100, reps: 5, done: false },
        ],
      },
    ]);
    const newer = makeWorkout('w2', new Date(2026, 11, 2, 17, 0), [
      {
        exerciseId: SQUAT,
        name: 'Squat (Barbell)',
        sets: [
          { weightKg: 110, reps: 3 },
          { weightKg: 90, reps: 8 },
        ],
      },
      { exerciseId: BENCH, name: 'Bench Press (Barbell)', sets: [{ weightKg: 80, reps: 8 }] },
    ]);

    expect(exerciseHistory([older, newer], SQUAT)).toEqual([
      {
        workoutId: 'w2',
        date: newer.startedAt,
        type: 'weight_reps',
        sets: [
          { weightKg: 110, reps: 3, durationS: null, distanceM: null, isPr: true },
          { weightKg: 90, reps: 8, durationS: null, distanceM: null, isPr: false },
        ],
      },
      {
        workoutId: 'w1',
        date: older.startedAt,
        type: 'weight_reps',
        sets: [{ weightKg: 100, reps: 5, durationS: null, distanceM: null, isPr: false }],
      },
    ]);
  });

  test('Given workouts without the exercise, unfinished workouts or no workouts, when exerciseHistory is called, then they are omitted and the list is empty', () => {
    const benchOnly = makeWorkout('w1', new Date(2026, 10, 20, 17, 0), [
      { exerciseId: BENCH, name: 'Bench Press (Barbell)', sets: [{ weightKg: 80, reps: 8 }] },
    ]);
    const active: WorkoutView = {
      ...makeWorkout('w-active', new Date(2026, 11, 5, 17, 0), [
        { exerciseId: SQUAT, name: 'Squat (Barbell)', sets: [{ weightKg: 100, reps: 5 }] },
      ]),
      endedAt: null,
    };

    expect(exerciseHistory([benchOnly, active], SQUAT)).toEqual([]);
    expect(exerciseHistory([], SQUAT)).toEqual([]);
  });

  test('Given history rows, when ExerciseHistoryList renders, then each row shows its date and weight × reps sets', async () => {
    await wrap(
      <ExerciseHistoryList
        rows={[
          {
            workoutId: 'w2',
            date: new Date(2026, 10, 20, 17, 0),
            type: 'weight_reps',
            sets: [
              { weightKg: 100, reps: 5, durationS: null, distanceM: null, isPr: false },
              { weightKg: 90, reps: 8, durationS: null, distanceM: null, isPr: false },
            ],
          },
        ]}
      />,
    );

    expect(screen.getByText('20. nov. 2026')).toBeTruthy();
    expect(screen.getByText('100 kg × 5 · 90 kg × 8')).toBeTruthy();
  });

  test('Given the user prefers lbs, when ExerciseHistoryList renders, then weights are converted for display', async () => {
    await wrap(
      <ExerciseHistoryList
        rows={[
          {
            workoutId: 'w2',
            date: new Date(2026, 10, 20, 17, 0),
            type: 'weight_reps',
            sets: [{ weightKg: 100, reps: 5, durationS: null, distanceM: null, isPr: false }],
          },
        ]}
      />,
      { 'settings.weightUnit': 'lbs' },
    );

    expect(screen.getByText('220,5 lbs × 5')).toBeTruthy();
  });

  describe('#257 values other than weight and reps', () => {
    const PLANK = 'f0000000-0000-4000-8000-000000000003';
    const session = (type: ExerciseType, sets: Partial<SetValues>[]) => {
      const workout = makeWorkout('w1', new Date(2026, 10, 20, 17, 0), [
        { exerciseId: PLANK, name: 'Exercise', sets: sets.map(() => ({ weightKg: null, reps: null })) },
      ]);
      const exercise = workout.exercises[0]!;
      const views = exercise.sets.map((set, i) => ({ ...set, ...sets[i] }));
      return exerciseHistory([{ ...workout, exercises: [{ ...exercise, type, sets: views }] }], PLANK);
    };

    test('Given plank 3 × 60 s, when I open the history, then the time of each set is shown and read out', async () => {
      await wrap(<ExerciseHistoryList rows={session('duration', [{ durationS: 60 }, { durationS: 60 }, { durationS: 60 }])} />);

      expect(screen.getByText('1:00 · 1:00 · 1:00')).toBeTruthy();
      expect(screen.getByLabelText('1:00, 1:00, 1:00')).toBeTruthy();
    });

    test.each<[ExerciseType, Partial<SetValues>, string]>([
      ['distance_duration', { distanceM: 5250, durationS: 1500 }, '5,25 km × 25:00'],
      ['distance_duration', { distanceM: 5000 }, '5 km'],
      ['short_distance_weight', { weightKg: 40, distanceM: 30 }, '40 kg × 30 m'],
      ['short_distance_weight', { distanceM: 30 }, '30 m'],
      ['floors_duration', { reps: 12, durationS: 300 }, '12 × 5:00'],
      ['duration', {}, '–'],
    ])('Given a %s set with %j, then every value it has is shown and read out: %s', async (type, values, text) => {
      await wrap(<ExerciseHistoryList rows={session(type, [values])} />);

      expect(screen.getByText(text)).toBeTruthy();
      expect(screen.getByLabelText(text)).toBeTruthy();
    });
  });

  test('Given no history rows, when ExerciseHistoryList renders, then an empty-state text is shown', async () => {
    await wrap(<ExerciseHistoryList rows={[]} />);

    expect(screen.getByText('Ingen fullførte økter med denne øvelsen ennå.')).toBeTruthy();
  });

  test('Given onSelectWorkout, when I tap a history row, then onSelectWorkout receives its workoutId', async () => {
    const onSelectWorkout = jest.fn();
    await wrap(
      <ExerciseHistoryList
        rows={[
          {
            workoutId: 'w2',
            date: new Date(2026, 10, 20, 17, 0),
            type: 'weight_reps',
            sets: [{ weightKg: 100, reps: 5, durationS: null, distanceM: null, isPr: false }],
          },
        ]}
        onSelectWorkout={onSelectWorkout}
      />,
    );

    await fireEvent.press(screen.getByTestId('exercise-history-w2'));
    expect(onSelectWorkout).toHaveBeenCalledWith('w2');
  });
});
