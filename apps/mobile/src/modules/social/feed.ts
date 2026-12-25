/** The feed on Hjem (#11): the newest workouts of the people the user follows, and one of them with its sets (#270). Needs the network; nothing is stored on the phone. */
import type { CompletedExercise, WorkoutSummary } from '@stormfit/contracts';
import type { SupabaseClient } from '@supabase/supabase-js';

import { fail, ok, type Result } from '@/lib/result';

import { SOCIAL_ERRORS } from './errors';
import { request, REQUEST_TIMEOUT_MS } from './request';
import { PROFILE_COLUMNS, type ProfileRow, toProfile, type UserProfile } from './users';

export interface FeedItem {
  workoutId: string;
  author: UserProfile;
  endedAt: Date;
  durationMin: number;
  notes: string | null;
  sets: number;
  /** Body weight counts, but vaguely (#259): never show it as exact. */
  volumeKg: number;
  exercises: { name: string; sets: number }[];
}

export interface FeedWorkout extends FeedItem {
  /** Null when the workout was published before the sets were part of it. */
  details: CompletedExercise[] | null;
}

export const FEED_LIMIT = 30;

/** What a workout in a list needs, without its sets. */
export const FEED_COLUMNS = `workout_id, started_at, ended_at, notes, summary, author:profiles(${PROFILE_COLUMNS})`;

export interface FeedRow {
  workout_id: string;
  started_at: string;
  ended_at: string;
  notes: string | null;
  /** The column defaults to `{}`; one such row must not take down the whole feed. */
  summary: Partial<WorkoutSummary>;
  author: ProfileRow;
}

export function toFeedItem(row: FeedRow): FeedItem {
  const endedAt = new Date(row.ended_at);
  return {
    workoutId: row.workout_id,
    author: toProfile(row.author),
    endedAt,
    durationMin: Math.max(0, Math.round((endedAt.getTime() - new Date(row.started_at).getTime()) / 60_000)),
    notes: row.notes?.trim() || null,
    sets: row.summary.totalSets ?? 0,
    volumeKg: row.summary.totalVolumeKg ?? 0,
    // An exercise with only warmups has no working sets to show.
    exercises: (row.summary.exercises ?? []).filter((e) => e.sets > 0).map(({ name, sets }) => ({ name, sets })),
  };
}

/** Row level security decides whose workouts come back. The user's own are left out: they are on Profil. */
export async function loadFeed(
  client: SupabaseClient,
  ownId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<FeedItem[]>> {
  const result = await request(
    client
      .schema('social')
      .from('feed_items')
      .select(FEED_COLUMNS)
      .neq('user_id', ownId)
      .order('ended_at', { ascending: false })
      .order('workout_id', { ascending: true })
      .limit(FEED_LIMIT),
    'loadFeed',
    SOCIAL_ERRORS.feedFailed,
    timeoutMs,
  );
  return result.ok ? ok(((result.value ?? []) as FeedRow[]).map(toFeedItem)) : result;
}

/** One workout with its sets. Row level security is the same as for the feed, so a workout the user may not see is not found. */
export async function loadFeedWorkout(
  client: SupabaseClient,
  workoutId: string,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<Result<FeedWorkout>> {
  const result = await request(
    client.schema('social').from('feed_items').select(`${FEED_COLUMNS}, exercises`).eq('workout_id', workoutId).maybeSingle(),
    'loadFeedWorkout',
    SOCIAL_ERRORS.feedFailed,
    timeoutMs,
  );
  if (!result.ok) return result;
  if (!result.value) return fail(SOCIAL_ERRORS.workoutNotFound);
  const row = result.value as FeedRow & { exercises: CompletedExercise[] | null };
  return ok({ ...toFeedItem(row), details: row.exercises });
}
