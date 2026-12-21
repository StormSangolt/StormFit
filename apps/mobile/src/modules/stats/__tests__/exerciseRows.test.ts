import { exerciseHeadline, filterExerciseRows, sortExerciseRows, type ExerciseRow } from '@/modules/stats';

const T1 = new Date('2026-12-01T17:00:00.000Z');
const T2 = new Date('2026-12-05T17:00:00.000Z');
const T3 = new Date('2026-12-10T17:00:00.000Z');

const ROWS: ExerciseRow[] = [
  {
    exerciseId: 'ex-bench',
    name: 'Bench Press (Barbell)',
    primaryMuscles: ['chest'],
    lastTrainedAt: T2,
    sessionCount: 4,
    bestE1rmKg: 100,
  },
  {
    exerciseId: 'ex-squat',
    name: 'Knebøy',
    primaryMuscles: ['quadriceps', 'glutes'],
    lastTrainedAt: null,
    sessionCount: 7,
    bestE1rmKg: null,
  },
  {
    exerciseId: 'ex-row',
    name: 'Barbell Row',
    primaryMuscles: ['upper_back'],
    lastTrainedAt: T3,
    sessionCount: 4,
    bestE1rmKg: 80,
  },
  {
    exerciseId: 'ex-curl',
    name: 'Biceps Curl',
    primaryMuscles: ['biceps'],
    lastTrainedAt: T1,
    sessionCount: 1,
    bestE1rmKg: 30,
  },
];

describe('Exercise rows sort and filter (#316)', () => {
  test('Given rows, when sorting by recent, then the most recently trained comes first and untrained rows last', () => {
    const sorted = sortExerciseRows(ROWS, 'recent');
    expect(sorted.map((r) => r.exerciseId)).toEqual(['ex-row', 'ex-bench', 'ex-curl', 'ex-squat']);
  });

  test('Given rows, when sorting by sessions, then most sessions come first and equal counts use name as tiebreak', () => {
    const sorted = sortExerciseRows(ROWS, 'sessions');
    expect(sorted.map((r) => r.exerciseId)).toEqual(['ex-squat', 'ex-row', 'ex-bench', 'ex-curl']);
  });

  test('Given rows, when sorting by e1RM, then the highest e1RM comes first and rows without e1RM last', () => {
    const sorted = sortExerciseRows(ROWS, 'e1rm');
    expect(sorted.map((r) => r.exerciseId)).toEqual(['ex-bench', 'ex-row', 'ex-curl', 'ex-squat']);
  });

  test('Given rows, when sorting by name, then they are sorted A–Å with Norwegian letter order', () => {
    const rows: ExerciseRow[] = [
      { ...ROWS[0]!, exerciseId: 'a', name: 'Åpning' },
      { ...ROWS[0]!, exerciseId: 'b', name: 'Øvelse' },
      { ...ROWS[0]!, exerciseId: 'c', name: 'Benkpress' },
      { ...ROWS[0]!, exerciseId: 'd', name: 'Knebøy' },
    ];
    const sorted = sortExerciseRows(rows, 'name');
    expect(sorted.map((r) => r.exerciseId)).toEqual(['c', 'd', 'b', 'a']);
  });

  test('Given rows and a query, when filtering, then name matches ignore case and accents', () => {
    expect(filterExerciseRows(ROWS, { query: 'KNEBØY' }).map((r) => r.exerciseId)).toEqual(['ex-squat']);
    expect(filterExerciseRows(ROWS, { query: 'kneboy' }).map((r) => r.exerciseId)).toEqual(['ex-squat']);
    expect(filterExerciseRows(ROWS, { query: 'biceps' }).map((r) => r.exerciseId)).toEqual(['ex-curl']);

    const accented: ExerciseRow[] = [
      { ...ROWS[0]!, exerciseId: 'e', name: 'Développé' },
      { ...ROWS[0]!, exerciseId: 'f', name: 'Markløft' },
    ];
    expect(filterExerciseRows(accented, { query: 'developpe' }).map((r) => r.exerciseId)).toEqual(['e']);
    expect(filterExerciseRows(accented, { query: 'markloft' }).map((r) => r.exerciseId)).toEqual(['f']);
  });

  test('Given rows and a muscle filter, when filtering, then only rows with that primary muscle match', () => {
    expect(filterExerciseRows(ROWS, { muscle: 'chest' }).map((r) => r.exerciseId)).toEqual(['ex-bench']);
    expect(filterExerciseRows(ROWS, { muscle: 'quadriceps' }).map((r) => r.exerciseId)).toEqual(['ex-squat']);
  });

  test('Given squat with quadriceps and glutes as primary muscles, when filtering on glutes, then squat matches (#126)', () => {
    expect(filterExerciseRows(ROWS, { muscle: 'glutes' }).map((r) => r.exerciseId)).toEqual(['ex-squat']);
  });

  test('Given rows without e1RM for bodyweight and time exercises, when sorting by e1RM, then they come last in name order (#126)', () => {
    const rows: ExerciseRow[] = [
      { ...ROWS[0]!, exerciseId: 'plank', name: 'Plank', bestE1rmKg: null },
      { ...ROWS[0]!, exerciseId: 'pull', name: 'Chin Up', bestE1rmKg: null },
      { ...ROWS[0]!, exerciseId: 'bench', name: 'Bench', bestE1rmKg: 90 },
    ];
    expect(sortExerciseRows(rows, 'e1rm').map((r) => r.exerciseId)).toEqual(['bench', 'pull', 'plank']);
  });

  test('Given rows, when filtering with both query and muscle, then both filters apply together', () => {
    expect(filterExerciseRows(ROWS, { query: 'barbell', muscle: 'chest' }).map((r) => r.exerciseId)).toEqual([
      'ex-bench',
    ]);
    expect(filterExerciseRows(ROWS, { query: 'barbell', muscle: 'quadriceps' })).toEqual([]);
  });

  test('Given rows and no filter, when filtering, then all rows are returned in a new array', () => {
    const result = filterExerciseRows(ROWS, {});
    expect(result).toEqual(ROWS);
    expect(result).not.toBe(ROWS);
  });

  test('Given non-Latin queries and invalid numbers/dates, when filtering or sorting, then non-ASCII text is preserved and NaN values sort last', () => {
    expect(filterExerciseRows(ROWS, { query: 'Спина' })).toEqual([]);
    const nonLatin: ExerciseRow[] = [{ ...ROWS[0]!, exerciseId: 'cy', name: 'Тяга Спина' }];
    expect(filterExerciseRows(nonLatin, { query: 'спина' }).map((r) => r.exerciseId)).toEqual(['cy']);

    const withInvalid: ExerciseRow[] = [
      { ...ROWS[0]!, exerciseId: 'bad', name: 'Alpha', lastTrainedAt: new Date(Number.NaN), bestE1rmKg: Number.NaN },
      { ...ROWS[0]!, exerciseId: 'good', name: 'Beta', lastTrainedAt: T1, bestE1rmKg: 50 },
    ];
    expect(sortExerciseRows(withInvalid, 'recent').map((r) => r.exerciseId)).toEqual(['good', 'bad']);
    expect(sortExerciseRows(withInvalid, 'e1rm').map((r) => r.exerciseId)).toEqual(['good', 'bad']);
  });

  describe('the best value per row (#126)', () => {
    const none = {
      heaviestKg: null,
      heaviestReps: null,
      mostReps: null,
      longestDurationS: null,
      leastAssistKg: null,
      leastAssistReps: null,
    };

    test('Given a weighted lift, then the row shows the heaviest set', () => {
      expect(exerciseHeadline({ ...none, type: 'bodyweight_weighted', heaviestKg: 20, heaviestReps: 6, mostReps: 15 })).toEqual({
        kind: 'weight',
        kg: 20,
        reps: 6,
      });
    });

    test('Given pull-ups without weight, then the row shows the most reps', () => {
      expect(exerciseHeadline({ ...none, type: 'reps_only', mostReps: 12 })).toEqual({ kind: 'reps', reps: 12 });
    });

    test('Given a plank, then the row shows the longest time', () => {
      expect(exerciseHeadline({ ...none, type: 'duration', longestDurationS: 90 })).toEqual({ kind: 'duration', seconds: 90 });
    });

    test('Given an assisted exercise, then the row shows the least help, or no help when a set had none', () => {
      expect(exerciseHeadline({ ...none, type: 'bodyweight_assisted', mostReps: 8, leastAssistKg: 30, leastAssistReps: 6 })).toEqual({
        kind: 'assist',
        kg: 30,
        reps: 6,
      });
      expect(exerciseHeadline({ ...none, type: 'bodyweight_assisted', mostReps: 8, leastAssistKg: 0, leastAssistReps: 4 })).toEqual({
        kind: 'unassisted',
        reps: 4,
      });
    });

    test('Given ticked sets without values, then the row has no best value', () => {
      expect(exerciseHeadline({ ...none, type: 'distance_duration' })).toEqual({ kind: 'none' });
    });
  });
});
