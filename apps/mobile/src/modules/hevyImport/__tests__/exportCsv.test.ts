import { parseCsv, parseHevyCsv, workoutsToCsv } from '@/modules/hevyImport';
import type { WorkoutView } from '@/modules/workout';

const USER = '00000000-0000-4000-8000-000000000001';

const makeSet = (
  id: string,
  position: number,
  values: Partial<WorkoutView['exercises'][number]['sets'][number]> = {},
): WorkoutView['exercises'][number]['sets'][number] => ({
  id,
  position,
  setKind: 'normal',
  weightKg: null,
  reps: null,
  durationS: null,
  distanceM: null,
  completedAt: new Date(2026, 11, 1, 18, 35),
  ...values,
});

const makeExercise = (
  id: string,
  position: number,
  name: string,
  sets: WorkoutView['exercises'][number]['sets'],
): WorkoutView['exercises'][number] => ({
  id,
  exerciseId: `ex-${id}`,
  position,
  notes: null,
  name,
  type: 'weight_reps',
  artwork: { hevyTemplateId: null, primaryMuscles: [], secondaryMuscles: [], equipment: null },
  defaultRestSec: 90,
  sets,
});

const makeWorkout = (
  id: string,
  title: string | null,
  startedAt: Date,
  endedAt: Date,
  exercises: WorkoutView['exercises'],
): WorkoutView => ({
  id,
  userId: USER,
  routineId: null,
  title,
  startedAt,
  endedAt,
  notes: null,
  visibility: 'private',
  exercises,
});

const pushA = makeWorkout('w1', 'Push A', new Date(2026, 11, 1, 17, 30), new Date(2026, 11, 1, 18, 35), [
  makeExercise('e1', 0, 'Bench Press (Barbell)', [
    makeSet('s1', 0, { setKind: 'warmup', weightKg: 40, reps: 10 }),
    makeSet('s2', 1, { weightKg: 80, reps: 5 }),
    makeSet('s3', 2, { setKind: 'drop', weightKg: 60, reps: 10 }),
    makeSet('s4', 3, { setKind: 'failure', weightKg: 85, reps: 3 }),
  ]),
  makeExercise('e2', 1, 'Running', [makeSet('s5', 0, { distanceM: 1500, durationS: 420 })]),
]);

const core = makeWorkout('w2', 'Core', new Date(2026, 11, 3, 18, 0), new Date(2026, 11, 3, 19, 10), [
  makeExercise('e3', 0, 'Plank', [makeSet('s6', 0, { durationS: 60 })]),
]);

const workouts = [pushA, core];

describe('#85 export workouts to a Hevy-like CSV', () => {
  test('Given finished workouts, when workoutsToCsv is called, then it returns a header and one row per set with empty fields for empty values', () => {
    const rows = parseCsv(workoutsToCsv(workouts, 'kg'));

    expect(rows[0]).toEqual([
      'title',
      'start_time',
      'end_time',
      'description',
      'exercise_title',
      'exercise_notes',
      'set_index',
      'set_type',
      'weight_kg',
      'reps',
      'distance_km',
      'duration_seconds',
      'start_utc_offset',
      'end_utc_offset',
    ]);
    expect(rows).toHaveLength(1 + 4 + 1 + 1);
    expect(rows[1]!.slice(0, 12)).toEqual([
      'Push A',
      '2026-12-01T17:30',
      '2026-12-01T18:35',
      '',
      'Bench Press (Barbell)',
      '',
      '0',
      'warmup',
      '40',
      '10',
      '',
      '',
    ]);
    expect(rows[3]!.slice(0, 12)).toEqual([
      'Push A',
      '2026-12-01T17:30',
      '2026-12-01T18:35',
      '',
      'Bench Press (Barbell)',
      '',
      '2',
      'dropset',
      '60',
      '10',
      '',
      '',
    ]);
    expect(rows[5]!.slice(0, 12)).toEqual([
      'Push A',
      '2026-12-01T17:30',
      '2026-12-01T18:35',
      '',
      'Running',
      '',
      '0',
      'normal',
      '',
      '',
      '1.5',
      '420',
    ]);
    expect(rows[6]!.slice(0, 12)).toEqual(['Core', '2026-12-03T18:00', '2026-12-03T19:10', '', 'Plank', '', '0', 'normal', '', '', '', '60']);

    const lbsRows = parseCsv(workoutsToCsv([pushA], 'lbs'));
    expect(lbsRows[0]![8]).toBe('weight_lbs');
    expect(lbsRows[1]![8]).toBe('88.2');
    expect(lbsRows[2]![8]).toBe('176.4');
  });

  test('Given fields with commas, quotes or line breaks, when workoutsToCsv is called, then they are quoted according to RFC 4180', () => {
    const tricky = makeWorkout(
      'w3',
      'Push, "A"\nline',
      new Date(2026, 11, 5, 17, 0),
      new Date(2026, 11, 5, 18, 0),
      [makeExercise('e4', 0, 'Bench, "Press"', [makeSet('s7', 0, { weightKg: 80, reps: 5 })])],
    );

    const csv = workoutsToCsv([tricky], 'kg');
    expect(csv).toContain('"Push, ""A""\nline"');
    expect(csv).toContain('"Bench, ""Press"""');

    const rows = parseCsv(csv);
    expect(rows[1]![0]).toBe('Push, "A"\nline');
    expect(rows[1]![4]).toBe('Bench, "Press"');
  });

  test('Given workout and exercise notes, when the export is read again, then the notes are kept', () => {
    const noted = {
      ...pushA,
      notes: 'Lett økt, "rolig"\nto linjer',
      exercises: pushA.exercises.map((e) => ({ ...e, notes: `Notat for ${e.name}` })),
    };
    const parsed = parseHevyCsv(workoutsToCsv([noted]));
    expect(parsed.ok && parsed.value.workouts[0]!.description).toBe(noted.notes);
    expect(parsed.ok && parsed.value.workouts[0]!.exercises.map((e) => e.notes)).toEqual([
      'Notat for Bench Press (Barbell)',
      'Notat for Running',
    ]);
  });

  test('Given a CSV made by workoutsToCsv, when it is read with parseHevyCsv, then it gives the same workouts', () => {
    const parsed = parseHevyCsv(workoutsToCsv(workouts, 'kg'));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.value.skipped).toEqual([]);
    expect(
      parsed.value.workouts.map((workout) => ({
        title: workout.title,
        startedAt: workout.startedAt,
        endedAt: workout.endedAt,
        exercises: workout.exercises.map((exercise) => ({
          title: exercise.title,
          sets: exercise.sets.map((set) => ({
            kind: set.kind,
            weightKg: set.weightKg,
            reps: set.reps,
            durationS: set.durationS,
            distanceM: set.distanceM,
          })),
        })),
      })),
    ).toEqual(
      workouts.map((workout) => ({
        title: workout.title,
        startedAt: workout.startedAt,
        endedAt: workout.endedAt,
        exercises: workout.exercises.map((exercise) => ({
          title: exercise.name,
          sets: exercise.sets.map((set) => ({
            kind: set.setKind,
            weightKg: set.weightKg,
            reps: set.reps,
            durationS: set.durationS,
            distanceM: set.distanceM,
          })),
        })),
      })),
    );
  });
});

describe('#167 the CSV export writes the time zone', () => {
  afterEach(() => jest.restoreAllMocks());

  const offsets = () => parseCsv(workoutsToCsv([pushA])).map((row) => row.slice(-2))[1];

  test('Given a zone with DST, when I export, then start and end each get their own UTC offset', () => {
    // As in Norway when summer time ends between the start and the end.
    jest.spyOn(Date.prototype, 'getTimezoneOffset').mockImplementation(function (this: Date) {
      return this.getTime() === pushA.startedAt.getTime() ? -120 : -60;
    });
    expect(offsets()).toEqual(['+02:00', '+01:00']);
  });

  test('Given a zone west of UTC with a half hour, when I export, then the offset is negative with minutes', () => {
    jest.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(210);
    expect(offsets()).toEqual(['-03:30', '-03:30']);
  });
});
