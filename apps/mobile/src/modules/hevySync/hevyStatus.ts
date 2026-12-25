/** What became of the workouts sent to Hevy (#22). The server sends them; the app only asks and can say «try again». */
import type { SupabaseClient } from '@supabase/supabase-js';

import { ok, type Result } from '@/lib/result';
import { supabase } from '@/lib/supabase';

import { requestFailed } from './requestFailed';

const PROBLEM_ERRORS = ['key_rejected', 'workout_rejected', 'unavailable', 'unexpected'] as const;
export type HevyProblemError = (typeof PROBLEM_ERRORS)[number];

export interface HevyProblem {
  workoutId: string;
  /** `waiting`: the server tries again by itself. `failed`: it has given up. */
  state: 'waiting' | 'failed';
  error: HevyProblemError;
}

export interface HevyStatus {
  sent: number;
  /** Workouts Hevy did not get at the first try, newest first. */
  problems: HevyProblem[];
}

function toProblem(raw: unknown): HevyProblem[] {
  const { workoutId, state, error } = (raw ?? {}) as Record<string, unknown>;
  if (typeof workoutId !== 'string') return [];
  // A newer server may have reasons this version does not know.
  const known = PROBLEM_ERRORS.find((e) => e === error) ?? 'unexpected';
  return [{ workoutId, state: state === 'failed' ? 'failed' : 'waiting', error: known }];
}

export async function loadHevyStatus(client: Pick<SupabaseClient, 'rpc'> = supabase): Promise<Result<HevyStatus>> {
  const { data, error, status } = await client.rpc('hevy_sync_status');
  if (error) return requestFailed(status, 'status');
  const answer = (data ?? {}) as { sent?: unknown; problems?: unknown };
  return ok({
    sent: Number(answer.sent) || 0,
    problems: Array.isArray(answer.problems) ? answer.problems.flatMap(toProblem) : [],
  });
}

/** Makes the user's workouts that Hevy did not get due now; the server sends them within a minute or two. */
export async function retryHevySync(client: Pick<SupabaseClient, 'rpc'> = supabase): Promise<Result> {
  const { error, status } = await client.rpc('retry_hevy_sync');
  return error ? requestFailed(status, 'retry') : ok();
}
