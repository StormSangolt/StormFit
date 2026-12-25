/** Sends the jobs that are due to Hevy, one at a time. The database, network and clock are passed in. */
import type { WorkoutCompletedV3Exercise, WorkoutCompletedV3Payload } from '../../../contracts/src/events.ts';
import { createHevyClient, type HevyClient, HevyError } from './hevy.ts';
import { findTemplate, libraryTemplateId, toCustomExercise, toHevyWorkout } from './mapping.ts';

export interface Job {
  workoutId: string;
  userId: string;
  claimId: string;
  payload: WorkoutCompletedV3Payload;
  /** When the workout may first have been sent without Hevy confirming it. Null: Hevy does not have it. */
  uncertainSince: Date | null;
  apiKey: string;
}

/** Shown to the user by the app. Never text from Hevy. */
export type JobError = 'key_rejected' | 'workout_rejected' | 'unavailable' | 'unexpected';

export type JobResult =
  | { outcome: 'succeeded'; hevyWorkoutId: string | null }
  | { outcome: 'skipped' }
  | { outcome: 'retry' | 'failed'; error: JobError; notSent: boolean };

/** The functions in the `hevy` schema (20261225000700_hevy_worker.sql). */
export interface JobStore {
  claim(): Promise<Job | null>;
  mappings(userId: string, exerciseIds: string[]): Promise<Map<string, string>>;
  saveMapping(userId: string, exerciseId: string, templateId: string): Promise<void>;
  /** False when the job is no longer this run's: it must not be sent. */
  markSending(job: Job): Promise<boolean>;
  finish(job: Job, result: JobResult): Promise<boolean>;
}

export interface WorkerDeps {
  store: JobStore;
  fetch: typeof fetch;
  hevyUrl: string;
  now: () => number;
  /** Only ids, outcomes and status codes: never the key, notes or names. */
  log: (entry: { workoutId: string; outcome: string; error?: string; status?: number | null }) => void;
  timeoutMs?: number;
}

const MAX_JOBS = 20;
const MAX_RUN_MS = 60_000;
/** Hevy's clock and ours may differ. */
const CLOCK_MARGIN_MS = 5 * 60_000;

/**
 * Finds the exercise in Hevy for every exercise in the workout (#20): Hevy's own id when we have it,
 * else the one used last time, else one with the same name, else a new custom exercise. The list is
 * read each time, so an exercise the user deleted in Hevy, or a key for another account, is noticed.
 */
async function resolveTemplates(job: Job, store: JobStore, hevy: HevyClient): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  const unknown = new Map<string, WorkoutCompletedV3Exercise>();
  for (const exercise of job.payload.exercises) {
    const id = libraryTemplateId(exercise);
    if (id) ids.set(exercise.exerciseId, id);
    else unknown.set(exercise.exerciseId, exercise);
  }
  if (unknown.size === 0) return ids;

  const templates = await hevy.listTemplates();
  const known = new Set(templates.map((t) => t.id));
  const saved = await store.mappings(job.userId, [...unknown.keys()]);
  for (const [exerciseId, exercise] of unknown) {
    const before = saved.get(exerciseId);
    let id = before && known.has(before) ? before : findTemplate(exercise, templates);
    if (!id) {
      const custom = toCustomExercise(exercise);
      id = await hevy.createCustomExercise(custom);
      templates.push({ id, title: custom.title, type: custom.exercise_type });
    }
    if (id !== before) await store.saveMapping(job.userId, exerciseId, id);
    ids.set(exerciseId, id);
  }
  return ids;
}

function resultOf(error: unknown, sending: boolean): JobResult {
  if (!(error instanceof HevyError)) return { outcome: 'retry', error: 'unexpected', notSent: false };
  const notSent = sending && error.refused;
  if (error.status === 401 || error.status === 403) return { outcome: 'failed', error: 'key_rejected', notSent };
  if (error.refused && error.status !== 429) return { outcome: 'failed', error: 'workout_rejected', notSent };
  return { outcome: 'retry', error: 'unavailable', notSent };
}

/** Handles one job. Null when the job was taken away before it was sent. */
async function runJob(job: Job, deps: WorkerDeps): Promise<{ result: JobResult | null; status?: number | null }> {
  const hevy = createHevyClient({ apiKey: job.apiKey, baseUrl: deps.hevyUrl, fetch: deps.fetch, timeoutMs: deps.timeoutMs });
  let sending = false;
  try {
    if (job.payload.exercises.length === 0) return { result: { outcome: 'skipped' } };
    if (job.uncertainSince) {
      const { startedAt, endedAt } = job.payload;
      const since = new Date(job.uncertainSince.getTime() - CLOCK_MARGIN_MS);
      const hevyWorkoutId = await hevy.findWorkout(startedAt, endedAt, since);
      if (hevyWorkoutId) return { result: { outcome: 'succeeded', hevyWorkoutId } };
    }
    const workout = toHevyWorkout(job.payload, await resolveTemplates(job, deps.store, hevy));
    if (!(await deps.store.markSending(job))) return { result: null };
    sending = true;
    return { result: { outcome: 'succeeded', hevyWorkoutId: await hevy.createWorkout(workout) } };
  } catch (error) {
    return { result: resultOf(error, sending), status: error instanceof HevyError ? error.status : undefined };
  }
}

/** Runs until no job is due, or for about a minute. Returns how many jobs were handled. */
export async function runWorker(deps: WorkerDeps): Promise<number> {
  const startedAt = deps.now();
  let handled = 0;
  while (handled < MAX_JOBS && deps.now() - startedAt < MAX_RUN_MS) {
    const job = await deps.store.claim();
    if (!job) break;
    handled++;
    const { result, status } = await runJob(job, deps);
    if (!result) {
      deps.log({ workoutId: job.workoutId, outcome: 'taken-away' });
      continue;
    }
    await deps.store.finish(job, result);
    const error = 'error' in result ? result.error : undefined;
    deps.log({ workoutId: job.workoutId, outcome: result.outcome, error, status });
    if (status === 429) break; // the limit is shared by everyone on our address
  }
  return handled;
}
