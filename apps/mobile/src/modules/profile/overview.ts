import { and, count, eq, gte, isNotNull, lte } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';
import { volumeSumSql, workingSetSql } from '@/lib/setRules';

import { computeWeekStreaks, localDateKey, startOfIsoWeek } from './calendar';

export interface WeekDayStatus {
  date: Date;
  dayNumber: number;
  trained: boolean;
  /** Finished workouts started this day. */
  workoutIds: string[];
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

function buildWeekDays(monday: Date, today: Date, idsByDay: ReadonlyMap<string, string[]>): WeekDayStatus[] {
  const todayKey = localDateKey(today);
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const key = localDateKey(date);
    return {
      date,
      dayNumber: date.getDate(),
      trained: idsByDay.has(key),
      workoutIds: idsByDay.get(key) ?? [],
      isToday: key === todayKey,
    };
  });
}

/** Empty overview for signed-out / unloaded states. */
export function emptyProfileOverview(today: Date): ProfileOverview {
  return { week: emptyWeekSummary(today), currentStreakWeeks: 0 };
}

/**
 * Loads Profile's week summary and active streak directly from SQLite without hydrating
 * full WorkoutViews or reading every exercise/set into JS.
 */
export function loadProfileOverview(db: AppDb, userId: string, today: Date): ProfileOverview {
  // Only start times are needed for the streak.
  const finishedWorkouts = db
    .select({ startedAt: workouts.startedAt })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
    .all();

  return {
    week: loadWeekSummary(db, userId, today),
    currentStreakWeeks: computeWeekStreaks(finishedWorkouts, today).currentStreakWeeks,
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
    days: buildWeekDays(monday, today, new Map()),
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
    .select({ id: workouts.id, startedAt: workouts.startedAt, endedAt: workouts.endedAt })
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

  const idsByDay = new Map<string, string[]>();
  let workoutCount = 0;
  let totalDurationS = 0;

  for (const w of weekWorkouts) {
    const key = localDateKey(w.startedAt);
    idsByDay.set(key, [...(idsByDay.get(key) ?? []), w.id]);
    workoutCount += 1;
    const end = w.endedAt ?? w.startedAt;
    totalDurationS += Math.max(0, Math.round((end.getTime() - w.startedAt.getTime()) / 1000));
  }

  const setTotals = db
    .select({
      workingSets: count(),
      volumeKg: volumeSumSql,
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
        workingSetSql,
      ),
    )
    .get();

  return {
    days: buildWeekDays(monday, today, idsByDay),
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
