/**
 * Edge Function: sends waiting workouts to Hevy (#21). Woken by pg_cron (`hevy.wake_worker`), which
 * proves who it is with the shared secret. Setup and secrets: docs/OPERATIONS.md, «Hevy-worker».
 */
import postgres from 'npm:postgres@3.4.7';

import type { WorkoutCompletedV3Payload } from '../../../contracts/src/events.ts';
import { type JobStore, runWorker } from './worker.ts';

const secret = Deno.env.get('HEVY_WORKER_SECRET') ?? '';
const hevyUrl = Deno.env.get('HEVY_API_URL') ?? 'https://api.hevyapp.com';

interface ClaimRow {
  workout_id: string;
  user_id: string;
  claim_id: string;
  payload: WorkoutCompletedV3Payload;
  uncertain_since: Date | null;
  api_key: string;
}

function createStore(sql: postgres.Sql): JobStore {
  return {
    async claim() {
      const [row] = await sql<ClaimRow[]>`select * from hevy.claim_job()`;
      if (!row) return null;
      return {
        workoutId: row.workout_id,
        userId: row.user_id,
        claimId: row.claim_id,
        payload: row.payload,
        uncertainSince: row.uncertain_since,
        apiKey: row.api_key,
      };
    },
    async mappings(userId, exerciseIds) {
      const rows = await sql<{ exercise_id: string; hevy_exercise_template_id: string }[]>`
        select exercise_id, hevy_exercise_template_id from hevy.exercise_mappings
        where user_id = ${userId} and exercise_id in ${sql(exerciseIds)}`;
      return new Map(rows.map((r) => [r.exercise_id, r.hevy_exercise_template_id]));
    },
    async saveMapping(userId, exerciseId, templateId) {
      await sql`
        insert into hevy.exercise_mappings (user_id, exercise_id, hevy_exercise_template_id)
        values (${userId}, ${exerciseId}, ${templateId})
        on conflict (user_id, exercise_id) do update set hevy_exercise_template_id = excluded.hevy_exercise_template_id`;
    },
    async markSending(job) {
      const [row] = await sql<{ ok: boolean }[]>`select hevy.mark_sending(${job.workoutId}, ${job.claimId}) as ok`;
      return row?.ok === true;
    },
    async finish(job, result) {
      const hevyId = result.outcome === 'succeeded' ? result.hevyWorkoutId : null;
      const error = 'error' in result ? result.error : null;
      const notSent = 'notSent' in result && result.notSent;
      const [row] = await sql<{ ok: boolean }[]>`
        select hevy.finish_job(${job.workoutId}, ${job.claimId}, ${result.outcome}, ${hevyId}, ${error}, ${notSent}) as ok`;
      return row?.ok === true;
    },
  };
}

async function sameSecret(given: string): Promise<boolean> {
  const digest = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  const [a, b] = await Promise.all([digest(given), digest(secret)]);
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}

async function run(): Promise<void> {
  const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1 });
  try {
    await runWorker({
      store: createStore(sql),
      fetch,
      hevyUrl,
      now: () => Date.now(),
      log: (entry) => console.log(JSON.stringify({ flow: 'hevySend', ...entry })),
    });
  } catch (error) {
    // A job that was under way is given out again when its lock expires. The message could hold data.
    console.error(JSON.stringify({ flow: 'hevySend', outcome: 'crashed', type: error instanceof Error ? error.name : typeof error }));
  } finally {
    await sql.end({ timeout: 5 });
  }
}

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST' || secret === '' || !(await sameSecret(request.headers.get('x-worker-secret') ?? ''))) {
    return new Response(null, { status: 401 });
  }
  // Answers at once: pg_net does not wait for the jobs.
  EdgeRuntime.waitUntil(run());
  return new Response(null, { status: 202 });
});
