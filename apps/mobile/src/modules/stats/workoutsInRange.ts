/** Finished workouts started in a date range, read from local SQLite (only the range, not the whole history). */
import { and, asc, eq, gte, isNotNull, lte } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { workouts } from '@/db/schema';
import { getWorkoutViews, type WorkoutView } from '@/modules/workout';

export function loadWorkoutsInRange(db: AppDb, userId: string, range: { from: Date; to: Date }): WorkoutView[] {
  const ids = db
    .select({ id: workouts.id })
    .from(workouts)
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        gte(workouts.startedAt, range.from),
        lte(workouts.startedAt, range.to),
      ),
    )
    .orderBy(asc(workouts.startedAt))
    .all()
    .map((row) => row.id);
  return getWorkoutViews(db, ids);
}

/** When the user's first finished workout started, or null without any. */
export function firstFinishedWorkoutAt(db: AppDb, userId: string): Date | null {
  const row = db
    .select({ startedAt: workouts.startedAt })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
    .orderBy(asc(workouts.startedAt))
    .limit(1)
    .get();
  return row?.startedAt ?? null;
}

/** Start times of all the user's finished workouts, for marking training days in the calendar. */
export function listWorkoutDates(db: AppDb, userId: string): Date[] {
  return db
    .select({ startedAt: workouts.startedAt })
    .from(workouts)
    .where(and(eq(workouts.userId, userId), isNotNull(workouts.endedAt)))
    .all()
    .map((row) => row.startedAt);
}
