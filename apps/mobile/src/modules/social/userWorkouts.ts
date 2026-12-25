/** The workouts and numbers of one user the reader follows (#271). Needs the network; nothing is stored on the phone. */
import type { SupabaseClient } from '@supabase/supabase-js';

import { ok, type Result } from '@/lib/result';

import { SOCIAL_ERRORS } from './errors';
import { FEED_COLUMNS, type FeedItem, type FeedRow, toFeedItem } from './feed';
import { request, REQUEST_TIMEOUT_MS } from './request';

export const WORKOUTS_PAGE = 20;
export const STATS_WEEKS = 8;
const VOLUME_DAYS = 30;

/** The last workout of a page, as the server wrote it: a Date would drop the microseconds and skip or repeat workouts. */
export interface WorkoutCursor {
  endedAt: string;
  workoutId: string;
}

export interface WorkoutPage {
  items: FeedItem[];
  /** Where the next page starts; null when there are no more. */
  next: WorkoutCursor | null;
}

export interface RecordSet {
  /** The logged weight, never body weight. Null when the set had none. */
  weightKg: number | null;
  reps: number;
}

export interface ExerciseStats {
  exerciseId: string;
  name: string;
  /** Number of workouts with the exercise. */
  workouts: number;
  heaviest: RecordSet | null;
  mostReps: RecordSet | null;
}

export interface ProfileStats {
  workouts: number;
  /** The last 30 days. Body weight counts, but vaguely (#259): never show it as exact. */
  volumeKg: number;
  /** Workouts per week, oldest first; the last one is this week. */
  weeks: { start: Date; workouts: number }[];
  /** Most trained first. */
  exercises: ExerciseStats[];
}

/** Newest first. The policy on `feed_items` decides what comes back, as in the feed. */
export async function loadUserWorkouts(
  client: SupabaseClient,
  userId: string,
  after: WorkoutCursor | null,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<WorkoutPage>> {
  // The owner may read their own private workouts, but they are never on the profile.
  let query = client.schema('social').from('feed_items').select(FEED_COLUMNS).eq('user_id', userId).neq('visibility', 'private');
  if (after) {
    query = query.or(`ended_at.lt."${after.endedAt}",and(ended_at.eq."${after.endedAt}",workout_id.gt.${after.workoutId})`);
  }
  const result = await request(
    query.order('ended_at', { ascending: false }).order('workout_id', { ascending: true }).limit(WORKOUTS_PAGE),
    'loadUserWorkouts',
    SOCIAL_ERRORS.feedFailed,
    timeoutMs,
  );
  if (!result.ok) return result;
  const rows = (result.value ?? []) as FeedRow[];
  const last = rows.length === WORKOUTS_PAGE ? rows[rows.length - 1] : undefined;
  return ok({ items: rows.map(toFeedItem), next: last ? { endedAt: last.ended_at, workoutId: last.workout_id } : null });
}

/** Local midnight on the Monday of each of the last `count` weeks, oldest first. */
export function recentWeekStarts(now: Date, count: number): Date[] {
  const monday = now.getDate() - ((now.getDay() + 6) % 7);
  return Array.from({ length: count }, (_, index) => new Date(now.getFullYear(), now.getMonth(), monday - 7 * (count - 1 - index)));
}

/** Counted on the server, under the same access as the feed. */
export async function loadProfileStats(
  client: SupabaseClient,
  userId: string,
  now: Date,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<ProfileStats>> {
  const starts = recentWeekStarts(now, STATS_WEEKS);
  const result = await request(
    client.schema('social').rpc('profile_stats', {
      p_user_id: userId,
      p_volume_since: new Date(now.getTime() - VOLUME_DAYS * 24 * 60 * 60_000).toISOString(),
      p_week_starts: starts.map((start) => start.toISOString()),
    }),
    'loadProfileStats',
    SOCIAL_ERRORS.statsFailed,
    timeoutMs,
  );
  if (!result.ok) return result;
  const stats = result.value as Omit<ProfileStats, 'weeks'> & { weeks: number[] };
  return ok({ ...stats, weeks: starts.map((start, index) => ({ start, workouts: stats.weeks[index] ?? 0 })) });
}
