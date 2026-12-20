/** The user's own training history on Profil: finished workouts only, newest first, a page at a time. */
import type { AppDb } from '@/db';
import { countFinishedWorkouts, getWorkoutViews, listFinishedWorkoutIds, type WorkoutView } from '@/modules/workout';

/** How many workouts are read at first, and how many more each time the list reaches the bottom. */
export const HISTORY_PAGE_SIZE = 3;

export interface ProfileHistory {
  /** Number of finished workouts. An active workout is not counted until it is finished. */
  finishedCount: number;
  /** The newest `limit` finished workouts, newest first. */
  workouts: WorkoutView[];
  /** True when there are older finished workouts than the ones read. */
  hasMore: boolean;
}

/** Reads the first `limit` finished workouts from local SQLite, so it works offline. */
export function loadProfileHistory(db: AppDb, userId: string, limit: number): ProfileHistory {
  const finishedCount = countFinishedWorkouts(db, userId);
  // One read for the whole page, not one per workout (#90: slow with a long imported history).
  const workouts = getWorkoutViews(db, listFinishedWorkoutIds(db, userId, limit));
  return { finishedCount, workouts, hasMore: workouts.length < finishedCount };
}
