import { count } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workouts } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import { HEVY_IMPORT_ERRORS, type HevyFile, importHevyWorkouts, parseCsv, parseHevyCsv, parseHevyDate, planHevyImport, workoutsToCsv } from '@/modules/hevyImport';
import {
  getPreviousSets,
  getWorkoutView,
  getWorkoutViews,
  saveWorkout,
  saveWorkoutEdits,
  changeDraftNotes,
  draftFromView,
  listFinishedWorkoutIds,
  startWorkoutFromPlan,
  type RepositoryDeps,
} from '@/modules/workout';
import { OFFLINE_USER_ID } from '@/lib/offlineMode';
import { adoptLocalUser } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const ACCOUNT = '00000000-0000-4000-8000-0000000000aa'; // the account signed in after offline use
const BENCH = TEST_BENCH_ID;
const MYSTERY = 'f0000000-0000-4000-8000-000000000009'; // the user's own exercise, not in the library
const TODAY = new Date('2026-12-10T17:00:00.000Z');
// Relative to apps/mobile, where Jest runs. A made-up export in Hevy's format: never a real one.
const { readFileSync } = jest.requireActual('fs') as { readFileSync: (path: string, encoding: 'utf8') => string };
const SAMPLE = readFileSync('src/modules/hevyImport/__tests__/fixtures/hevy-sample.csv', 'utf8');
const library = TEST_EXERCISES;

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

function parsedSample(): HevyFile {
  const parsed = parseHevyCsv(SAMPLE);
  if (!parsed.ok) throw new Error(parsed.code);
  return parsed.value;
}

describe('#85 import workouts from a Hevy CSV', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => TODAY, newId: sequentialIds() };
    seedExerciseLibrary(db, library);
  });

  /** The user creates the exercise the sample's «Legs» workout is missing. */
  const addMysteryExercise = () =>
    db.insert(exercises).values({ id: MYSTERY, name: 'Mystery Machine Press', type: 'weight_reps', isCustom: true, ownerId: USER }).run();

  const counts = () => ({
    workouts: db.select({ n: count() }).from(workouts).get()!.n,
    sets: db.select({ n: count() }).from(sets).get()!.n,
  });

  test('Given the sample export, when I preview it, then I see how many workouts and sets will be imported and what is left out', () => {
    const plan = planHevyImport(db, USER, parsedSample());

    expect(plan.workouts.map((w) => w.title)).toEqual(['Push A', 'Push B']);
    expect(plan.setCount).toBe(6 + 4);
    expect(plan.alreadyImported).toBe(0);
    expect(plan.skipped).toEqual([
      { kind: 'badDate', title: 'Broken', value: 'sometime last week' },
      { kind: 'emptySets', count: 1 },
      { kind: 'deferred', title: 'Legs', startedAt: new Date(2026, 11, 3, 18, 0), missing: ['Mystery Machine Press'] },
    ]);
    // Preview writes nothing.
    expect(counts()).toEqual({ workouts: 0, sets: 0 });
  });

  test('Given the sample export, when I import it, then dates, exercises, weights and reps are right', () => {
    addMysteryExercise();
    const result = importHevyWorkouts(deps, USER, parsedSample());
    expect(result.ok).toBe(true);

    const ids = listFinishedWorkoutIds(db, USER); // newest first
    expect(ids).toHaveLength(3);
    const [pushB, legs, pushA] = ids.map((id) => getWorkoutView(db, id)!);

    // Hevy's times are local time on the phone.
    expect(pushA!.startedAt).toEqual(new Date(2026, 11, 1, 17, 30));
    expect(pushA!.endedAt).toEqual(new Date(2026, 11, 1, 18, 35));
    expect(pushA!.notes).toBe('Første økt, "lett"');
    expect(pushA!.visibility).toBe('private');
    expect(pushA!.exercises.map((e) => e.name)).toEqual(['Bench Press (Barbell)', 'Overhead Press (Barbell)']);
    expect(pushA!.exercises[0]!.sets.map((s) => [s.setKind, s.weightKg, s.reps])).toEqual([
      ['warmup', 40, 10],
      ['normal', 80, 5],
      ['normal', 82.5, 5],
      ['failure', 85, 3],
    ]);
    expect(pushA!.exercises[1]!.notes).toBe('Tung i dag, men ok');
    // Every imported set counts as done, at the end of the workout.
    expect(pushA!.exercises.flatMap((e) => e.sets).every((s) => s.completedAt?.getTime() === pushA!.endedAt!.getTime())).toBe(true);

    expect(legs!.startedAt).toEqual(new Date(2026, 11, 3, 18, 0));
    expect(legs!.exercises.map((e) => e.name)).toEqual(['Squat (Barbell)', 'Mystery Machine Press', 'Plank']);
    expect(legs!.exercises[0]!.sets.map((s) => [s.weightKg, s.reps])).toEqual([
      [100, 5],
      [100, 5],
      [100, 4],
    ]);
    expect(legs!.exercises[2]!.sets.map((s) => s.durationS)).toEqual([60]);

    expect(pushB!.exercises.map((e) => e.name)).toEqual(['Bench Press (Barbell)', 'Running']);
    expect(pushB!.exercises[0]!.sets.map((s) => s.setKind)).toEqual(['normal', 'normal', 'drop']);
    expect(pushB!.exercises[1]!.sets.map((s) => [s.distanceM, s.durationS])).toEqual([[1500, 420]]);

    // Only the importing user gets the workouts.
    expect(listFinishedWorkoutIds(db, OTHER_USER)).toEqual([]);
  });

  test('Given an imported file, when I import the same file again, then I have the same number of workouts and sets', () => {
    importHevyWorkouts(deps, USER, parsedSample());
    const first = counts();

    const again = planHevyImport(db, USER, parsedSample());
    expect(again.workouts).toHaveLength(0);
    expect(again.alreadyImported).toBe(2);

    const result = importHevyWorkouts(deps, USER, parsedSample());
    expect(result.ok && result.value.workouts).toHaveLength(0);
    expect(counts()).toEqual(first);
    expect(first).toEqual({ workouts: 2, sets: 10 });
  });

  test('#174 Given a file imported as the offline user and moved to the account, when the same file is imported again, then 0 workouts are imported and they show as already imported', () => {
    importHevyWorkouts(deps, OFFLINE_USER_ID, parsedSample());
    adoptLocalUser(db, OFFLINE_USER_ID, ACCOUNT);
    const first = counts();

    const again = planHevyImport(db, ACCOUNT, parsedSample());
    expect(again).toMatchObject({ workouts: [], alreadyImported: 2, setCount: 0 });

    const result = importHevyWorkouts(deps, ACCOUNT, parsedSample());
    expect(result.ok && result.value.workouts).toHaveLength(0);
    expect(counts()).toEqual(first);
    expect(listFinishedWorkoutIds(db, ACCOUNT)).toHaveLength(2);
  });

  test('#174 Given offline imports moved to the account, when the same file is read in another time zone, then no workout is added twice', () => {
    importHevyWorkouts(deps, OFFLINE_USER_ID, parsedSample());
    adoptLocalUser(db, OFFLINE_USER_ID, ACCOUNT);

    const elsewhere = parsedSample();
    for (const w of elsewhere.workouts) {
      w.startedAt = new Date(w.startedAt.getTime() - 3_600_000);
      w.endedAt = new Date(w.endedAt.getTime() - 3_600_000);
    }
    expect(planHevyImport(db, ACCOUNT, elsewhere)).toMatchObject({ workouts: [], alreadyImported: 2 });
  });

  test('Given an imported bench workout, when I start a workout with bench press, then «Forrige» shows its weight and reps', () => {
    importHevyWorkouts(deps, USER, parsedSample());

    const started = startWorkoutFromPlan(deps, USER, { routineId: null, exercises: [{ exerciseId: BENCH, sets: 3 }] });
    expect(started.ok).toBe(true);
    // The newest imported bench workout is Push B (8 Dec).
    expect(getPreviousSets(db, USER, [BENCH]).get(BENCH)).toEqual([
      { weightKg: 85, reps: 5, durationS: null, distanceM: null },
      { weightKg: 87.5, reps: 3, durationS: null, distanceM: null },
      { weightKg: 60, reps: 10, durationS: null, distanceM: null },
    ]);
  });

  test('Given a file imported in one time zone, when I import it again after moving to another, then no workout is added twice', () => {
    importHevyWorkouts(deps, USER, parsedSample());
    const first = counts();

    // The same file read on a phone one hour further east (Lisbon -> Oslo): the
    // wall-clock text is the same, the computed instants are an hour earlier.
    const elsewhere = parsedSample();
    for (const w of elsewhere.workouts) {
      w.startedAt = new Date(w.startedAt.getTime() - 3_600_000);
      w.endedAt = new Date(w.endedAt.getTime() - 3_600_000);
    }
    expect(planHevyImport(db, USER, elsewhere)).toMatchObject({ workouts: [], alreadyImported: 2 });
    importHevyWorkouts(deps, USER, elsewhere);
    expect(counts()).toEqual(first);
  });

  test('Given the same file imported on two phones, when both sync, then the workouts, exercises and sets have the same ids', async () => {
    const otherPhone = await createTestDb();
    seedExerciseLibrary(otherPhone, library);
    importHevyWorkouts(deps, USER, parsedSample());
    let n = 0;
    importHevyWorkouts({ db: otherPhone, now: () => TODAY, newId: () => `other-phone-id-${++n}` }, USER, parsedSample());

    const ids = (d: AppDb) => ({
      workouts: d.select({ id: workouts.id }).from(workouts).all().map((r) => r.id).sort(),
      sets: d.select({ id: sets.id }).from(sets).all().map((r) => r.id).sort(),
    });
    expect(ids(otherPhone)).toEqual(ids(db));
    expect(ids(db).sets).toHaveLength(10);
  });

  test('Given a workout with an exercise missing from the library, when I import, then the whole workout waits, and when the exercise exists, then choosing the file again imports it complete', () => {
    importHevyWorkouts(deps, USER, parsedSample());
    // Legs (squat, the missing exercise and plank) is not partly imported.
    expect(listFinishedWorkoutIds(db, USER).map((id) => getWorkoutView(db, id)!.startedAt)).not.toContainEqual(new Date(2026, 11, 3, 18, 0));

    addMysteryExercise();
    const again = planHevyImport(db, USER, parsedSample());
    expect(again.alreadyImported).toBe(2);
    expect(again.workouts.map((w) => w.title)).toEqual(['Legs']);
    expect(again.skipped.filter((n) => n.kind === 'deferred')).toEqual([]);

    importHevyWorkouts(deps, USER, parsedSample());
    const legs = listFinishedWorkoutIds(db, USER)
      .map((id) => getWorkoutView(db, id)!)
      .find((w) => w.startedAt.getTime() === new Date(2026, 11, 3, 18, 0).getTime())!;
    expect(legs.exercises.map((e) => [e.name, e.sets.length])).toEqual([
      ['Squat (Barbell)', 3],
      ['Mystery Machine Press', 2],
      ['Plank', 1],
    ]);
    expect(counts()).toEqual({ workouts: 3, sets: 16 });
  });

  test('#27 Given a file with an unknown exercise, when I choose an exercise for it and import, then the whole workout comes in linked to my choice', () => {
    const links = new Map([['Mystery Machine Press', BENCH]]);
    expect(planHevyImport(db, USER, parsedSample()).unmatched).toEqual(['Mystery Machine Press']);
    const plan = planHevyImport(db, USER, parsedSample(), links);
    expect(plan.workouts.map((w) => w.title)).toEqual(['Push A', 'Legs', 'Push B']);
    expect(plan.unmatched).toEqual(['Mystery Machine Press']);

    importHevyWorkouts(deps, USER, parsedSample(), links);
    const legs = getWorkoutView(db, listFinishedWorkoutIds(db, USER)[1]!)!;
    expect(legs.exercises.map((e) => e.name)).toEqual(['Squat (Barbell)', 'Bench Press (Barbell)', 'Plank']);
  });

  test('#27 Given a choice that is not an exercise of mine, when I preview, then the workout still waits', () => {
    db.insert(exercises).values({ id: MYSTERY, name: 'Theirs', type: 'weight_reps', isCustom: true, ownerId: OTHER_USER }).run();
    const plan = planHevyImport(db, USER, parsedSample(), new Map([['Mystery Machine Press', MYSTERY]]));
    expect(plan.workouts.map((w) => w.title)).toEqual(['Push A', 'Push B']);
  });

  test('#27 Given sets with kg and reps, when the choice is a duration exercise, then the workout waits', () => {
    const plank = library.find((e) => e.title === 'Plank')!.uuid;
    const plan = planHevyImport(db, USER, parsedSample(), new Map([['Mystery Machine Press', plank]]));
    expect(plan.workouts.map((w) => w.title)).toEqual(['Push A', 'Push B']);
    expect(plan.skipped).toContainEqual(expect.objectContaining({ kind: 'deferred', title: 'Legs', missing: ['Mystery Machine Press'] }));
  });

  test('#27 Given one set of an unknown exercise without reps, when the choice needs reps, then the workout waits', () => {
    const file = parsedSample();
    const mystery = file.workouts.flatMap((w) => w.exercises).find((e) => e.title === 'Mystery Machine Press')!;
    mystery.sets[1]!.reps = null;
    const plan = planHevyImport(db, USER, file, new Map([['Mystery Machine Press', BENCH]]));
    expect(plan.workouts.map((w) => w.title)).toEqual(['Push A', 'Push B']);
  });

  test('#27 Given a workout imported with a chosen exercise, when I edit a note and save, then all its sets are still there', () => {
    importHevyWorkouts(deps, USER, parsedSample(), new Map([['Mystery Machine Press', BENCH]]));
    const before = counts();
    const legs = getWorkoutView(db, listFinishedWorkoutIds(db, USER)[1]!)!;
    expect(saveWorkoutEdits(deps, USER, changeDraftNotes(draftFromView(legs), legs.exercises[0]!.id, 'Edited')).ok).toBe(true);
    expect(counts()).toEqual(before);
  });

  test('#27 Given a file imported with a chosen exercise, when I import it again, then nothing is added twice', () => {
    importHevyWorkouts(deps, USER, parsedSample(), new Map([['Mystery Machine Press', BENCH]]));
    const first = counts();
    expect(planHevyImport(db, USER, parsedSample())).toMatchObject({ workouts: [], alreadyImported: 3, unmatched: [] });
    importHevyWorkouts(deps, USER, parsedSample());
    expect(counts()).toEqual(first);
  });

  test('Given a file that is not a Hevy export, when I read it, then I get a clear error and nothing is imported', () => {
    expect(parseHevyCsv('name,amount\nmilk,2\n')).toEqual({ ok: false, code: HEVY_IMPORT_ERRORS.notHevyCsv.code });
    expect(parseHevyCsv('')).toEqual({ ok: false, code: HEVY_IMPORT_ERRORS.notHevyCsv.code });
  });

  test('Given an export in pounds and miles, when I read it, then weights and distances are in kg and metres', () => {
    const csv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_miles,duration_seconds,rpe',
      'Lbs,"2 Dec 2026, 10:00","2 Dec 2026, 11:00",,Bench Press (Barbell),,,0,normal,225,5,,,',
      'Lbs,"2 Dec 2026, 10:00","2 Dec 2026, 11:00",,Running,,,0,normal,,,1,600,',
    ].join('\r\n');
    const parsed = parseHevyCsv(csv);
    expect(parsed.ok && parsed.value.workouts[0]!.exercises.map((e) => e.sets[0])).toEqual([
      { kind: 'normal', weightKg: 102.06, reps: 5, durationS: null, distanceM: null },
      { kind: 'normal', weightKg: null, reps: null, durationS: 600, distanceM: 1609.3 },
    ]);
  });

  test('Given the same exercise twice in one workout, when I read it, then it stays two separate exercises', () => {
    const csv = [
      'title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps',
      'A,"2 Dec 2026, 10:00","2 Dec 2026, 11:00",Bench Press (Barbell),0,normal,80,5',
      'A,"2 Dec 2026, 10:00","2 Dec 2026, 11:00",Squat (Barbell),0,normal,100,5',
      'A,"2 Dec 2026, 10:00","2 Dec 2026, 11:00",Bench Press (Barbell),0,normal,70,8',
    ].join('\n');
    const parsed = parseHevyCsv(csv);
    expect(parsed.ok && parsed.value.workouts[0]!.exercises.map((e) => [e.title, e.sets.length])).toEqual([
      ['Bench Press (Barbell)', 1],
      ['Squat (Barbell)', 1],
      ['Bench Press (Barbell)', 1],
    ]);
  });
});

describe('Hevy import of the app\'s own export and of values the server rejects', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => TODAY, newId: sequentialIds() };
    seedExerciseLibrary(db, library);
  });

  const header = 'title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps,distance_km,duration_seconds';
  const row = (title: string, index: number, weight: string, reps: string, km = '', seconds = '') =>
    `${title},"2 Dec 2026, 10:00","2 Dec 2026, 11:00",Bench Press (Barbell),${index},normal,${weight},${reps},${km},${seconds}`;
  const parse = (...rows: string[]) => {
    const parsed = parseHevyCsv([header, ...rows].join('\n'));
    if (!parsed.ok) throw new Error(parsed.code);
    return parsed.value;
  };

  test('Given a workout logged in the app, when I import the app\'s export of it, then it is not added again', () => {
    saveWorkout(deps, {
      id: '00000000-0000-4000-8000-0000000000b1',
      userId: USER,
      routineId: null,
      title: 'Logged in the app',
      startedAt: new Date(2026, 11, 2, 10, 0, 17, 483),
      endedAt: new Date(2026, 11, 2, 11, 0, 5, 120),
      notes: null,
      visibility: 'private',
      exercises: [
        {
          id: '00000000-0000-4000-8000-0000000000b2',
          exerciseId: BENCH,
          position: 0,
          notes: null,
          sets: [
            {
              id: '00000000-0000-4000-8000-0000000000b3',
              position: 0,
              setKind: 'normal',
              weightKg: 80,
              reps: 5,
              durationS: null,
              distanceM: null,
              completedAt: TODAY,
            },
          ],
        },
      ],
    });
    const exported = parseHevyCsv(workoutsToCsv(getWorkoutViews(db, listFinishedWorkoutIds(db, USER))));
    if (!exported.ok) throw new Error(exported.code);

    expect(planHevyImport(db, USER, exported.value)).toMatchObject({ workouts: [], alreadyImported: 1 });
    importHevyWorkouts(deps, USER, exported.value);
    expect(listFinishedWorkoutIds(db, USER)).toHaveLength(1);
    // Another user's workout at the same time does not count.
    expect(planHevyImport(db, OTHER_USER, exported.value).workouts).toHaveLength(1);
  });

  test('Given negative and too large numbers, when I import, then those sets are left out and reported', () => {
    const file = parse(
      row('A', 0, '-5', '5'),
      row('A', 1, '10000', '5'),
      row('A', 2, '80', '-1'),
      row('A', 3, '', '', '-1', '60'),
      row('A', 4, '', '', '1', '-60'),
      row('A', 5, '', '', '10000', '60'),
      row('A', 6, '80', '3000000000'),
      row('A', 7, '9999.99', '5'),
    );
    const plan = planHevyImport(db, USER, file);
    expect(plan.workouts[0]!.exercises[0]!.sets.map((s) => s.weightKg)).toEqual([9999.99]);
    expect(plan.skipped).toEqual([{ kind: 'invalidSets', title: 'A', startedAt: new Date(2026, 11, 2, 10, 0), count: 7 }]);
  });

  test('Given a workout where every set is invalid, when I preview it, then it is not imported and I see why', () => {
    const plan = planHevyImport(db, USER, parse(row('A', 0, '-5', '5')));
    expect(plan.workouts).toEqual([]);
    expect(plan.skipped.map((n) => n.kind)).toEqual(['invalidSets', 'emptyWorkout']);
  });

  test('Given a title over 200 characters, when I import, then it is cut to 200 and reported, and not again on a second import', () => {
    const file = parse(row('💪'.repeat(201), 0, '80', '5'));
    const plan = planHevyImport(db, USER, file);
    expect(plan.workouts[0]!.title).toBe('💪'.repeat(200));
    expect(plan.skipped.map((n) => n.kind)).toEqual(['titleShortened']);
    expect(planHevyImport(db, USER, parse(row('y'.repeat(200), 0, '80', '5'))).skipped).toEqual([]);

    importHevyWorkouts(deps, USER, file);
    expect(planHevyImport(db, USER, file).skipped).toEqual([]);
  });
});

describe('Hevy CSV reading', () => {
  test('quoted fields keep commas, doubled quotes and line breaks; a byte order mark and blank lines are ignored', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\n\n"two\nlines",\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['two\nlines', ''],
    ]);
  });

  test('dates in Hevy format, Norwegian month names and ISO are read as local time; impossible dates are rejected', () => {
    expect(parseHevyDate('26 Jan 2024, 09:13')).toEqual(new Date(2024, 0, 26, 9, 13));
    expect(parseHevyDate('3 okt 2025, 7:05')).toEqual(new Date(2025, 9, 3, 7, 5));
    expect(parseHevyDate('2024-01-26 09:13:00')).toEqual(new Date(2024, 0, 26, 9, 13));
    expect(parseHevyDate('2024-01-26T09:13:00Z')).toEqual(new Date('2024-01-26T09:13:00Z'));
    expect(parseHevyDate('31 Feb 2024, 09:13')).toBeNull();
    expect(parseHevyDate('yesterday')).toBeNull();
  });

  test('the start time as written identifies a workout, whatever the date format', () => {
    const header = 'title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps';
    const sourceStart = (start: string) => {
      const parsed = parseHevyCsv(`${header}\nA,"${start}",,Squat (Barbell),0,normal,100,5\n`);
      return parsed.ok ? parsed.value.workouts[0]!.sourceStart : parsed.code;
    };
    expect(sourceStart('1 Dec 2026, 17:30')).toBe('2026-12-01T17:30');
    expect(sourceStart('1. des. 2026, 17.30')).toBe('2026-12-01T17:30');
    expect(sourceStart('2026-12-01 17:30')).toBe('2026-12-01T17:30');
  });
});

describe('#167 import a StormFit export made in another time zone', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => TODAY, newId: sequentialIds() };
    seedExerciseLibrary(db, library);
  });

  const header = 'title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps';
  const file = (start: string, end: string, offsets?: [string, string]): HevyFile => {
    const extra = offsets ? ',start_utc_offset,end_utc_offset' : '';
    const values = offsets ? `,${offsets.join(',')}` : '';
    const parsed = parseHevyCsv(`${header}${extra}\nPush,${start},${end},Bench Press (Barbell),0,normal,80,5${values}`);
    if (!parsed.ok) throw new Error(parsed.code);
    return parsed.value;
  };

  test('Given my own workout, when I import its export from another zone, then it is not added again', () => {
    saveWorkout(deps, {
      id: '00000000-0000-4000-8000-000000000167',
      userId: USER,
      routineId: null,
      title: 'Push',
      startedAt: new Date('2026-12-01T08:30:00.000Z'),
      endedAt: new Date('2026-12-01T09:30:00.000Z'),
      notes: null,
      visibility: 'private',
      exercises: [],
    });

    const plan = planHevyImport(db, USER, file('2026-12-01T17:30', '2026-12-01T18:30', ['+09:00', '+09:00']));

    expect(plan.alreadyImported).toBe(1);
    expect(plan.workouts).toEqual([]);
  });

  test('Given an imported workout, when the same times come with offsets, then it is recognised by the same id', () => {
    const without = file('2026-12-01T17:30', '2026-12-01T18:30');
    const withOffsets = file('2026-12-01T17:30', '2026-12-01T18:30', ['+09:00', '+09:00']);
    expect(withOffsets.workouts[0]!.sourceStart).toBe(without.workouts[0]!.sourceStart);
    expect(importHevyWorkouts(deps, USER, without).ok).toBe(true);

    expect(planHevyImport(db, USER, withOffsets).alreadyImported).toBe(1);
  });

  test('Given offset columns, when the file is read, then start and end are those instants in any zone', () => {
    const workout = file('2026-10-25T02:30', '2026-10-25T02:10', ['+02:00', '+01:00']).workouts[0]!;
    expect(workout.startedAt).toEqual(new Date('2026-10-25T00:30:00.000Z'));
    expect(workout.endedAt).toEqual(new Date('2026-10-25T01:10:00.000Z'));
  });

  test('Given empty or unreadable offsets, when the file is read, then the times are local as before', () => {
    const workout = file('2026-12-01T17:30', '2026-12-01T18:30', ['', 'CET']).workouts[0]!;
    expect(workout.startedAt).toEqual(new Date(2026, 11, 1, 17, 30));
    expect(workout.endedAt).toEqual(new Date(2026, 11, 1, 18, 30));
  });
});

test('Given a CSV weight with more than 2 decimals, when it is imported, then at most 2 decimals are stored, in kg and lbs (#256)', () => {
  const weightOf = (column: string, value: string) => {
    const parsed = parseHevyCsv(
      [
        `title,start_time,end_time,exercise_title,set_index,set_type,${column},reps`,
        `"A","1 Dec 2026, 17:00","1 Dec 2026, 18:00","Bicep Curl (Dumbbell)",0,normal,${value},8`,
      ].join('\n'),
    );
    return parsed.ok ? parsed.value.workouts[0]!.exercises[0]!.sets[0]!.weightKg : null;
  };

  expect(weightOf('weight_kg', '20.41166')).toBe(20.41);
  expect(weightOf('weight_lbs', '45')).toBe(20.41);
});
