import { and, count, eq, gte, isNotNull, lte, ne, sql } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';
import { summarizeWorkout, type WorkoutView } from '@/modules/workout';

import { computeWeekStreaks, localDateKey, startOfIsoWeek } from './calendar';

export interface WeekDayStatus {
  date: Date;
  dayNumber: number;
  trained: boolean;
  isToday: boolean;
}

export interface CurrentWeekSummary {
  days: WeekDayStatus[];
  workoutCount: number;
  totalDurationS: number;
  totalVolumeKg: number;
  workingSets: number;
}

export interface ProfileOverview {
  week: CurrentWeekSummary;
  currentStreakWeeks: number;
}

function roundVolumeKg(raw: number): number {
  return Math.round(raw * 100) / 100;
}

function buildWeekDays(monday: Date, today: Date, trainedKeys: ReadonlySet<string>): WeekDayStatus[] {
  const todayKey = localDateKey(today);
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const key = localDateKey(date);
    return {
      date,
      dayNumber: date.getDate(),
      trained: trainedKeys.has(key),
      isToday: key === todayKey,
    };
  });
}

/** Empty overview for signed-out / unloaded states. */
export function emptyProfileOverview(today: Date): ProfileOverview {
  const monday = startOfIsoWeek(today);
  return {
    week: {
      days: buildWeekDays(monday, today, new Set()),
      workoutCount: 0,
      totalDurationS: 0,
      totalVolumeKg: 0,
      workingSets: 0,
    },
    currentStreakWeeks: 0,
  };
}

/**
 * Loads Profile's week summary and active streak directly from SQLite without hydrating
 * full WorkoutViews or reading every exercise/set into JS.
 */
export function loadProfileOverview(db: AppDb, userId: string, today: Date): ProfileOverview {
  const monday = startOfIsoWeek(today);
  const sundayEnd = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59, 999);

  // Only workout timestamps are needed for streak + this week's day strip and duration.
  const finishedWorkouts = db
    .select({ startedAt: workouts.startedAt, endedAt: workouts.endedAt })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
    .all();

  const trainedKeys = new Set<string>();
  let workoutCount = 0;
  let totalDurationS = 0;

  for (const w of finishedWorkouts) {
    const t = w.startedAt.getTime();
    if (t < monday.getTime() || t > sundayEnd.getTime()) continue;
    trainedKeys.add(localDateKey(w.startedAt));
    workoutCount += 1;
    const end = w.endedAt ?? w.startedAt;
    totalDurationS += Math.max(0, Math.round((end.getTime() - t) / 1000));
  }

  // Aggregate working sets and volume for this week in SQL (excluding warmups and unticked sets).
  // Assisted exercises record the helping weight: more is weaker, so their sets count but add no volume.
  const setTotals = db
    .select({
      workingSets: count(),
      volumeKg: sql<number | null>`sum(case when ${exercises.type} = 'bodyweight_assisted' then 0 else ${sets.weightKg} * ${sets.reps} end)`,
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        gte(workouts.startedAt, monday),
        lte(workouts.startedAt, sundayEnd),
        isNotNull(sets.completedAt),
        ne(sets.setKind, 'warmup'),
      ),
    )
    .get();

  const streaks = computeWeekStreaks(finishedWorkouts, today);

  return {
    week: {
      days: buildWeekDays(monday, today, trainedKeys),
      workoutCount,
      totalDurationS,
      totalVolumeKg: roundVolumeKg(setTotals?.volumeKg ?? 0),
      workingSets: setTotals?.workingSets ?? 0,
    },
    currentStreakWeeks: streaks.currentStreakWeeks,
  };
}

/** Summarizes the user's current ISO week (Mon..Sun) from already-loaded workouts. */
export function summarizeCurrentWeek(workoutsList: readonly WorkoutView[], today: Date): CurrentWeekSummary {
  const monday = startOfIsoWeek(today);
  const sundayEnd = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59, 999);

  const trainedKeys = new Set<string>();
  let workoutCount = 0;
  let totalDurationS = 0;
  let totalVolumeKg = 0;
  let workingSets = 0;

  for (const w of workoutsList) {
    if (w.endedAt === null) continue;
    const t = w.startedAt.getTime();
    if (t < monday.getTime() || t > sundayEnd.getTime()) continue;
    trainedKeys.add(localDateKey(w.startedAt));
    const s = summarizeWorkout(w, w.endedAt);
    workoutCount += 1;
    totalDurationS += s.durationS;
    workingSets += s.workingSets;
    // Accumulate raw set volume before rounding once, matching the SQL sum in loadProfileOverview.
    for (const ex of w.exercises) {
      if (ex.type === 'bodyweight_assisted') continue;
      for (const set of ex.sets) {
        if (set.completedAt === null || set.setKind === 'warmup') continue;
        if (set.weightKg !== null && set.reps !== null) {
          totalVolumeKg += set.weightKg * set.reps;
        }
      }
    }
  }

  return {
    days: buildWeekDays(monday, today, trainedKeys),
    workoutCount,
    totalDurationS,
    totalVolumeKg: roundVolumeKg(totalVolumeKg),
    workingSets,
  };
}

/** Builds a 2-letter avatar fallback from the user's email or display name. */
export function profileInitials(email: string | undefined, fallback = 'SP'): string {
  const local = email?.split('@')[0]?.trim();
  if (!local) return fallback;
  const cleaned = local.replace(/[^a-zA-Z0-9]/g, '');
  if (cleaned.length >= 2) return cleaned.slice(0, 2).toUpperCase();
  return cleaned.length === 1 ? cleaned.toUpperCase() : fallback;
}

/** Empty week summary for a given week date (used when signed out). */
export function emptyWeekSummary(weekDate: Date, today: Date = weekDate): CurrentWeekSummary {
  const monday = startOfIsoWeek(weekDate);
  return {
    days: buildWeekDays(monday, today, new Set()),
    workoutCount: 0,
    totalDurationS: 0,
    totalVolumeKg: 0,
    workingSets: 0,
  };
}

/**
 * Loads one ISO week's summary (Mon..Sun containing `weekDate`) directly from SQLite.
 * Keeps `isToday` anchored to real `today` so browsing past weeks never marks a past day as today.
 */
export function loadWeekSummary(
  db: AppDb,
  userId: string,
  weekDate: Date,
  today: Date = weekDate,
): CurrentWeekSummary {
  const monday = startOfIsoWeek(weekDate);
  const sundayEnd = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6, 23, 59, 59, 999);

  const weekWorkouts = db
    .select({ startedAt: workouts.startedAt, endedAt: workouts.endedAt })
    .from(workouts)
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        gte(workouts.startedAt, monday),
        lte(workouts.startedAt, sundayEnd),
      ),
    )
    .all();

  const trainedKeys = new Set<string>();
  let workoutCount = 0;
  let totalDurationS = 0;

  for (const w of weekWorkouts) {
    trainedKeys.add(localDateKey(w.startedAt));
    workoutCount += 1;
    const end = w.endedAt ?? w.startedAt;
    totalDurationS += Math.max(0, Math.round((end.getTime() - w.startedAt.getTime()) / 1000));
  }

  // Same volume rule as loadProfileOverview: assisted sets count but add no volume.
  const setTotals = db
    .select({
      workingSets: count(),
      volumeKg: sql<number | null>`sum(case when ${exercises.type} = 'bodyweight_assisted' then 0 else ${sets.weightKg} * ${sets.reps} end)`,
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        gte(workouts.startedAt, monday),
        lte(workouts.startedAt, sundayEnd),
        isNotNull(sets.completedAt),
        ne(sets.setKind, 'warmup'),
      ),
    )
    .get();

  return {
    days: buildWeekDays(monday, today, trainedKeys),
    workoutCount,
    totalDurationS,
    totalVolumeKg: roundVolumeKg(setTotals?.volumeKg ?? 0),
    workingSets: setTotals?.workingSets ?? 0,
  };
}

/** Formats a Monday..Sunday range concisely, e.g. «8.–14. des» (nb) or «8–14 Dec» (en). */
export function formatWeekRange(monday: Date, locale: string): string {
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  const monthFmt = new Intl.DateTimeFormat(locale, { month: 'short' });
  const startMonth = monthFmt.format(monday).replace(/\.$/, '');
  const endMonth = monthFmt.format(sunday).replace(/\.$/, '');
  const isNb = locale.startsWith('nb') || locale.startsWith('no');
  const d1 = monday.getDate();
  const d2 = sunday.getDate();

  if (monday.getMonth() === sunday.getMonth()) {
    return isNb ? `${d1}.–${d2}. ${endMonth}` : `${d1}–${d2} ${endMonth}`;
  }
  return isNb ? `${d1}. ${startMonth}–${d2}. ${endMonth}` : `${d1} ${startMonth}–${d2} ${endMonth}`;
}
