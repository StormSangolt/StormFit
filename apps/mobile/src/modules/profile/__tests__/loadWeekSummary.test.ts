import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { formatWeekRange, loadWeekSummary } from '../overview';
import {
  addExercisesToWorkout,
  addSet,
  finishWorkout,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = 'f0000000-0000-4000-8000-000000000001';
const PULLUP = 'f0000000-0000-4000-8000-000000000002';

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

/** Day numbers (Mon..Sun) of a summary, as `month/day`, to compare calendar days without time zones. */
const dayKeys = (days: readonly { date: Date }[]) => days.map((d) => `${d.date.getMonth() + 1}/${d.date.getDate()}`);

describe('loadWeekSummary (#324): one ISO week read from SQLite', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let clock: Date;

  beforeEach(async () => {
    db = await createTestDb();
    clock = new Date(2026, 11, 16, 12, 0, 0);
    deps = { db, now: () => clock, newId: sequentialIds() };
    db.insert(exercises).values({ id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' }).run();
    db.insert(exercises).values({ id: PULLUP, name: 'Pull Up (Assisted)', type: 'bodyweight_assisted' }).run();
  });

  function logWorkout(startedAt: Date, exerciseId: string, weightKg: number, reps: number): void {
    clock = startedAt;
    const id = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, id, [exerciseId]);
    const exId = getWorkoutView(db, id)!.exercises[0]!.id;
    updateSet(deps, addSet(deps, exId), { weightKg, reps }, true);
    clock = new Date(startedAt.getTime() + 30 * 60 * 1000);
    expect(finishWorkout(deps, USER, id).ok).toBe(true);
  }

  it('Given a week without workouts, when I load it, then every number is zero and no day is marked trained', () => {
    const week = loadWeekSummary(db, USER, new Date(2026, 10, 2), new Date(2026, 11, 16));

    expect(week).toMatchObject({ workoutCount: 0, totalDurationS: 0, totalVolumeKg: 0, workingSets: 0 });
    expect(week.days.some((d) => d.trained)).toBe(false);
    expect(dayKeys(week.days)).toEqual(['11/2', '11/3', '11/4', '11/5', '11/6', '11/7', '11/8']);
  });

  it('Given a bench set and an assisted pull-up set, when I load the week, then volume skips the assisted set (the #293 rule)', () => {
    logWorkout(new Date(2026, 11, 8, 10, 0, 0), BENCH, 80, 5); // 400 kg
    logWorkout(new Date(2026, 11, 9, 10, 0, 0), PULLUP, 30, 8); // counts as a set, adds no volume

    const week = loadWeekSummary(db, USER, new Date(2026, 11, 9), new Date(2026, 11, 16));

    expect(week.workingSets).toBe(2);
    expect(week.totalVolumeKg).toBe(400);

  });

  it('Given ISO week 53 of 2026 (Mon 28 Dec to Sun 3 Jan), when I load it from either side of New Year, then both give the same Monday to Sunday and the same workouts', () => {
    logWorkout(new Date(2026, 11, 28, 9, 0, 0), BENCH, 100, 5); // Monday, 500 kg
    logWorkout(new Date(2027, 0, 3, 23, 30, 0), BENCH, 50, 10); // Sunday night in the new year, 500 kg
    logWorkout(new Date(2027, 0, 4, 0, 10, 0), BENCH, 20, 10); // Monday of ISO week 1, not in this week
    logWorkout(new Date(2026, 11, 27, 23, 50, 0), BENCH, 20, 10); // Sunday of ISO week 52, not in this week
    const today = new Date(2027, 0, 5);

    const fromDec = loadWeekSummary(db, USER, new Date(2026, 11, 30), today);
    const fromJan = loadWeekSummary(db, USER, new Date(2027, 0, 1), today);

    expect(dayKeys(fromDec.days)).toEqual(['12/28', '12/29', '12/30', '12/31', '1/1', '1/2', '1/3']);
    expect(dayKeys(fromJan.days)).toEqual(dayKeys(fromDec.days));
    expect(fromDec).toMatchObject({ workoutCount: 2, workingSets: 2, totalVolumeKg: 1000 });
    expect(fromJan.totalVolumeKg).toBe(1000);
    expect(fromDec.days.map((d) => d.trained)).toEqual([true, false, false, false, false, false, true]);
  });

  it('Given ISO week 1 of 2027 (Mon 4 Jan), when I load it, then it starts on Monday 4 Jan and only holds that week', () => {
    logWorkout(new Date(2027, 0, 3, 23, 30, 0), BENCH, 50, 10);
    logWorkout(new Date(2027, 0, 4, 0, 10, 0), BENCH, 20, 10); // 200 kg

    const week = loadWeekSummary(db, USER, new Date(2027, 0, 6), new Date(2027, 0, 6));

    expect(dayKeys(week.days)[0]).toBe('1/4');
    expect(week).toMatchObject({ workoutCount: 1, totalVolumeKg: 200 });
    expect(week.days[0]?.trained).toBe(true);
    expect(week.days[2]?.isToday).toBe(true);
  });

  it('Given the week of the Oslo spring-forward date (Sun 29 Mar 2026; a real DST change only under TZ=Europe/Oslo), when I load it, then it has seven calendar days and the Sunday-night workout is in it', () => {
    logWorkout(new Date(2026, 2, 23, 0, 5, 0), BENCH, 10, 10); // Monday just after midnight, 100 kg
    logWorkout(new Date(2026, 2, 29, 23, 30, 0), BENCH, 10, 10); // Sunday of the 23-hour day, 100 kg
    logWorkout(new Date(2026, 2, 30, 0, 5, 0), BENCH, 99, 10); // next Monday, not in this week

    const week = loadWeekSummary(db, USER, new Date(2026, 2, 25), new Date(2026, 2, 31));

    expect(dayKeys(week.days)).toEqual(['3/23', '3/24', '3/25', '3/26', '3/27', '3/28', '3/29']);
    expect(week).toMatchObject({ workoutCount: 2, totalVolumeKg: 200 });
    expect(week.days.map((d) => d.trained)).toEqual([true, false, false, false, false, false, true]);
  });

  it('Given the week of the Oslo fall-back date (Sun 25 Oct 2026; a real DST change only under TZ=Europe/Oslo), when I load it, then it has seven calendar days and the Sunday-night workout is in it', () => {
    logWorkout(new Date(2026, 9, 19, 0, 5, 0), BENCH, 10, 10); // Monday, 100 kg
    logWorkout(new Date(2026, 9, 25, 23, 30, 0), BENCH, 10, 10); // Sunday of the 25-hour day, 100 kg
    logWorkout(new Date(2026, 9, 26, 0, 5, 0), BENCH, 99, 10); // next Monday, not in this week

    const week = loadWeekSummary(db, USER, new Date(2026, 9, 21), new Date(2026, 9, 28));

    expect(dayKeys(week.days)).toEqual(['10/19', '10/20', '10/21', '10/22', '10/23', '10/24', '10/25']);
    expect(week).toMatchObject({ workoutCount: 2, totalVolumeKg: 200 });
  });

  it('Given a week across New Year, when I format its range, then it names both months in order', () => {
    expect(formatWeekRange(new Date(2026, 11, 28), 'nb')).toBe('28. des–3. jan');
    expect(formatWeekRange(new Date(2026, 11, 28), 'en')).toBe('28 Dec–3 Jan');
  });
});
