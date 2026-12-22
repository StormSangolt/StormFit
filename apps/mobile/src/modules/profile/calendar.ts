import { and, desc, eq, isNotNull } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';
import { volumeSumSql, workingSetSql } from '@/lib/setRules';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Formats a Date as local YYYY-MM-DD so calendar days match the user's wall clock. */
export function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Reads a `localDateKey` back; null for anything that is not a real YYYY-MM-DD date. */
export function parseDateKey(key: string | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '');
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return localDateKey(date) === key ? date : null;
}

/** Returns Monday 00:00:00 local time for the ISO week containing `date`. */
export function startOfIsoWeek(date: Date): Date {
  const day = date.getDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + diffToMonday);
}

/**
 * Returns a flat array of day numbers (1..daysInMonth) prefixed with `null`
 * placeholders so column 0 is always Monday and column 6 is Sunday.
 */
export function buildMonthGrid(year: number, monthIndex: number): (number | null)[] {
  const firstDay = new Date(year, monthIndex, 1).getDay(); // 0 = Sun
  const mondayOffset = firstDay === 0 ? 6 : firstDay - 1;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells: (number | null)[] = [];
  for (let i = 0; i < mondayOffset; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  return cells;
}

/**
 * What the calendar needs per finished workout. Small on purpose: loading full workouts
 * (exercises and sets) for the whole history made the screen slow to open.
 */
export interface CalendarWorkout {
  id: string;
  startedAt: Date;
  endedAt: Date | null;
  durationS: number;
  /** Sum of weight × reps over completed, non-warmup sets, excluding assisted exercises (same rule as the workout summary). */
  volumeKg: number;
}

export interface MonthCalendarSummary {
  year: number;
  monthIndex: number;
  workoutCount: number;
  totalDurationS: number;
  totalVolumeKg: number;
  avgDurationS: number;
  trainedDays: ReadonlySet<number>;
  workoutsByDay: ReadonlyMap<number, readonly CalendarWorkout[]>;
}

/** Aggregates finished workouts for a specific calendar month. */
export function summarizeCalendarMonth(
  workouts: readonly CalendarWorkout[],
  year: number,
  monthIndex: number,
): MonthCalendarSummary {
  const byDay = new Map<number, CalendarWorkout[]>();
  let totalDurationS = 0;
  let totalVolumeKg = 0;
  let workoutCount = 0;

  for (const w of workouts) {
    if (w.startedAt.getFullYear() !== year || w.startedAt.getMonth() !== monthIndex) continue;
    const day = w.startedAt.getDate();
    const list = byDay.get(day);
    if (list) list.push(w);
    else byDay.set(day, [w]);

    totalDurationS += w.durationS;
    totalVolumeKg += w.volumeKg;
    workoutCount += 1;
  }

  return {
    year,
    monthIndex,
    workoutCount,
    totalDurationS,
    totalVolumeKg,
    avgDurationS: workoutCount > 0 ? Math.round(totalDurationS / workoutCount) : 0,
    trainedDays: new Set(byDay.keys()),
    workoutsByDay: byDay,
  };
}

export interface WeekStreakSummary {
  currentStreakWeeks: number;
  bestStreakWeeks: number;
}

/**
 * Computes consecutive ISO weeks with at least one finished workout.
 * If the user has not trained yet in `today`'s week, a workout in the previous week
 * still counts toward the active streak.
 */
export function computeWeekStreaks(workouts: readonly Pick<CalendarWorkout, 'startedAt'>[], today: Date): WeekStreakSummary {
  if (workouts.length === 0) return { currentStreakWeeks: 0, bestStreakWeeks: 0 };

  const weekStarts = Array.from(
    new Set(workouts.map((w) => startOfIsoWeek(w.startedAt).getTime())),
  ).sort((a, b) => a - b);

  let best = 1;
  let run = 1;
  for (let i = 1; i < weekStarts.length; i++) {
    const diffDays = Math.round((weekStarts[i]! - weekStarts[i - 1]!) / MS_PER_DAY);
    if (diffDays === 7) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 1;
    }
  }

  const weekSet = new Set(weekStarts);
  const thisWeekDate = startOfIsoWeek(today);
  // Step by local calendar days (not fixed 7*24h ms) so DST transitions keep local Monday 00:00.
  const prevWeekDate = new Date(thisWeekDate.getFullYear(), thisWeekDate.getMonth(), thisWeekDate.getDate() - 7);
  const thisWeek = thisWeekDate.getTime();
  const prevWeek = prevWeekDate.getTime();
  let cursor = weekSet.has(thisWeek) ? thisWeek : weekSet.has(prevWeek) ? prevWeek : null;
  let current = 0;
  while (cursor !== null && weekSet.has(cursor)) {
    current += 1;
    const nextCursor = new Date(cursor);
    nextCursor.setDate(nextCursor.getDate() - 7);
    cursor = nextCursor.getTime();
  }

  return { currentStreakWeeks: current, bestStreakWeeks: best };
}

export interface YearCalendarSummary {
  year: number;
  workoutCount: number;
  totalDurationS: number;
  avgPerWeek: number;
  bestStreakWeeks: number;
  trainedDateKeys: ReadonlySet<string>;
}

/** Aggregates finished workouts for a full calendar year. */
export function summarizeCalendarYear(
  workouts: readonly CalendarWorkout[],
  year: number,
  today: Date,
): YearCalendarSummary {
  const yearWorkouts = workouts.filter((w) => w.startedAt.getFullYear() === year);
  let totalDurationS = 0;
  const trainedDateKeys = new Set<string>();

  for (const w of yearWorkouts) {
    trainedDateKeys.add(localDateKey(w.startedAt));
    totalDurationS += w.durationS;
  }

  const weeksElapsed =
    year < today.getFullYear()
      ? 52
      : year > today.getFullYear()
        ? 1
        : Math.max(
            1,
            Math.ceil((today.getTime() - new Date(year, 0, 1).getTime() + MS_PER_DAY) / (7 * MS_PER_DAY)),
          );

  const streaks = computeWeekStreaks(yearWorkouts, today);

  return {
    year,
    workoutCount: yearWorkouts.length,
    totalDurationS,
    avgPerWeek: Math.round((yearWorkouts.length / weeksElapsed) * 10) / 10,
    bestStreakWeeks: streaks.bestStreakWeeks,
    trainedDateKeys,
  };
}

/**
 * Builds a 7 (Mon..Sun) × N (52–53 weeks) boolean matrix covering every day of `year`
 * (including Dec 28–31), marking days with at least one finished workout.
 */
export function buildYearWeekMatrix(trainedDateKeys: ReadonlySet<string>, year: number): boolean[][] {
  const jan1 = new Date(year, 0, 1);
  const dec31 = new Date(year, 11, 31);
  const start = startOfIsoWeek(jan1);
  const lastWeekStart = startOfIsoWeek(dec31);
  const weekCount = Math.round((lastWeekStart.getTime() - start.getTime()) / (7 * MS_PER_DAY)) + 1;
  const rows: boolean[][] = Array.from({ length: 7 }, () => Array<boolean>(weekCount).fill(false));

  for (let week = 0; week < weekCount; week++) {
    for (let day = 0; day < 7; day++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + week * 7 + day);
      if (date.getFullYear() !== year) continue;
      if (trainedDateKeys.has(localDateKey(date))) {
        rows[day]![week] = true;
      }
    }
  }
  return rows;
}

const SWIPE_DISTANCE_THRESHOLD = 40;
const SWIPE_VELOCITY_THRESHOLD = 450;
const SWIPE_DISTANCE_RATIO = 0.25;
const MIN_WIDTH_SWIPE_DISTANCE = 60;

/**
 * Resolves a horizontal swipe gesture in the month calendar into a month step:
 * -1 = previous month (swipe right), +1 = next month (swipe left), 0 = stay.
 * When `width` is provided, requires 25% of the viewport width (at least 60px) or a quick flick.
 */
export function resolveMonthSwipeDelta(translationX: number, velocityX: number, width = 0): -1 | 0 | 1 {
  'worklet';
  const threshold = width > 0 ? Math.max(MIN_WIDTH_SWIPE_DISTANCE, width * SWIPE_DISTANCE_RATIO) : SWIPE_DISTANCE_THRESHOLD;
  if (translationX <= -threshold || velocityX <= -SWIPE_VELOCITY_THRESHOLD) return 1;
  if (translationX >= threshold || velocityX >= SWIPE_VELOCITY_THRESHOLD) return -1;
  return 0;
}

/**
 * Loads every finished workout of the user from local SQLite (100% offline) as small summary
 * rows: two joined tables and one SQL aggregate, no per-set objects. Full workouts are loaded
 * only for the day the user opens.
 */
export function loadCalendarWorkouts(db: AppDb, userId: string): CalendarWorkout[] {
  const rows = db
    .select({
      id: workouts.id,
      startedAt: workouts.startedAt,
      endedAt: workouts.endedAt,
      volume: volumeSumSql,
    })
    .from(workouts)
    .leftJoin(workoutExercises, eq(workoutExercises.workoutId, workouts.id))
    .leftJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .leftJoin(sets, and(eq(sets.workoutExerciseId, workoutExercises.id), workingSetSql))
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
    .groupBy(workouts.id)
    .orderBy(desc(workouts.startedAt))
    .all();
  return rows.map((r) => ({
    id: r.id,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    durationS: Math.max(0, Math.round(((r.endedAt ?? r.startedAt).getTime() - r.startedAt.getTime()) / 1000)),
    volumeKg: Math.round(Number(r.volume) * 100) / 100,
  }));
}
