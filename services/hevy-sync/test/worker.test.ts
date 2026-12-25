/** #20, #21: the worker against a fake Hevy server. The rules in the database are tested in supabase/tests/hevy_worker_test.sql. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'node:test';

import type { WorkoutCompletedV3Exercise, WorkoutCompletedV3Payload } from '../../contracts/src/events.ts';
import { type Job, type JobResult, type JobStore, runWorker } from '../functions/hevy-send-workouts/worker.ts';
import { FAKE_KEY, startFakeHevy } from './fakeHevy.ts';

const USER = 'aaaaaaaa-0000-4000-8000-000000000021';
const WORKOUT = 'dddddddd-0000-4000-8000-000000000021';
const NOW = Date.parse('2026-12-25T18:00:00Z');

const bench: WorkoutCompletedV3Exercise = {
  exerciseId: 'eeeeeeee-0000-4000-8000-000000000001',
  name: 'Bench Press (Barbell)',
  type: 'weight_reps',
  notes: 'Elbows in',
  hevyTemplateId: 'BENCH001',
  primaryMuscles: ['chest'],
  secondaryMuscles: ['triceps'],
  equipment: 'barbell',
  sets: [
    { kind: 'warmup', weightKg: 60, reps: 10, durationS: null, distanceM: null },
    { kind: 'drop', weightKg: 102.5, reps: 5, durationS: null, distanceM: null },
  ],
};
const custom: WorkoutCompletedV3Exercise = {
  exerciseId: 'eeeeeeee-0000-4000-8000-000000000002',
  name: 'Storm Cable Twist',
  type: 'bodyweight_weighted',
  notes: null,
  hevyTemplateId: null,
  primaryMuscles: ['abdominals', 'laser'],
  secondaryMuscles: ['lower_back', 'abdominals'],
  equipment: 'cable',
  sets: [{ kind: 'normal', weightKg: null, reps: 12, durationS: null, distanceM: null }],
};
const payload = (exercises: WorkoutCompletedV3Exercise[]): WorkoutCompletedV3Payload => ({
  workoutId: WORKOUT,
  userId: USER,
  routineId: null,
  startedAt: '2026-12-25T16:00:00.250+00:00',
  endedAt: '2026-12-25T17:00:00.750+00:00',
  title: 'Push',
  notes: 'Good one',
  visibility: 'followers',
  summary: { totalSets: 1, totalVolumeKg: 1, exercises: [] },
  exercises,
});

/** One job, with the rules of claim_job, mark_sending and finish_job that matter to the worker. */
function createStore(exercises: WorkoutCompletedV3Exercise[], apiKey = FAKE_KEY) {
  const mappings = new Map<string, string>();
  const results: JobResult[] = [];
  const state = { due: true, takenAway: false, uncertainSince: null as Date | null };
  const store: JobStore = {
    async claim(): Promise<Job | null> {
      if (!state.due) return null;
      state.due = false;
      return { workoutId: WORKOUT, userId: USER, claimId: 'claim', payload: payload(exercises), uncertainSince: state.uncertainSince, apiKey };
    },
    async mappings(_user, ids) {
      return new Map([...mappings].filter(([id]) => ids.includes(id)));
    },
    async saveMapping(_user, exerciseId, templateId) {
      mappings.set(exerciseId, templateId);
    },
    async markSending() {
      if (state.takenAway) return false;
      state.uncertainSince ??= new Date(NOW);
      return true;
    },
    async finish(_job, result) {
      results.push(result);
      if ('notSent' in result && result.notSent) state.uncertainSince = null;
      return true;
    },
  };
  return { store, state, mappings, results };
}

describe('sending workouts to Hevy', () => {
  let hevy: Awaited<ReturnType<typeof startFakeHevy>>;
  const logged: unknown[] = [];
  beforeEach(async () => {
    hevy = await startFakeHevy();
    logged.length = 0;
  });
  afterEach(() => hevy.stop());

  const run = (store: JobStore) =>
    runWorker({ store, fetch, hevyUrl: hevy.url, now: () => NOW, log: (entry) => logged.push(entry), timeoutMs: 2000 });
  /** The next try, as when the wait is over. */
  const runAgain = (job: ReturnType<typeof createStore>) => {
    job.state.due = true;
    return run(job.store);
  };

  test('Given a workout with one mapped and one unmapped exercise, when it is prepared, then the mapped gets its template id and the unmapped is made in Hevy', async () => {
    const job = createStore([bench, custom]);
    await run(job.store);

    const made = hevy.templates.find((t) => t.is_custom);
    assert.deepEqual(made.sent, {
      title: 'Storm Cable Twist',
      exercise_type: 'bodyweight_reps',
      equipment_category: 'machine',
      muscle_group: 'abdominals',
      other_muscles: ['lower_back'],
    });
    assert.deepEqual(hevy.workouts[0].exercises.map((e: any) => e.exercise_template_id), ['BENCH001', made.id]);
    assert.equal(job.mappings.get(custom.exerciseId), made.id);
  });

  test('Given a waiting job, when the worker runs against a fake Hevy, then the workout is sent once and the job gets its status and Hevy id', async () => {
    const job = createStore([bench]);
    assert.equal(await run(job.store), 1);

    assert.equal(hevy.count('POST /v1/workouts'), 1);
    assert.deepEqual(job.results, [{ outcome: 'succeeded', hevyWorkoutId: 'hevy-1' }]);
    assert.deepEqual(hevy.workouts[0], {
      id: 'hevy-1',
      title: 'Push',
      description: 'Good one',
      start_time: '2026-12-25T16:00:00Z',
      end_time: '2026-12-25T17:00:00Z',
      is_private: false,
      exercises: [
        {
          exercise_template_id: 'BENCH001',
          superset_id: null,
          pinned_notes: [{ content: 'Elbows in' }],
          sets: [
            { type: 'warmup', weight_kg: 60, reps: 10, distance_meters: null, duration_seconds: null, custom_metric: null },
            { type: 'dropset', weight_kg: 102.5, reps: 5, distance_meters: null, duration_seconds: null, custom_metric: null },
          ],
        },
      ],
    });
  });

  test('Given Hevy took the workout but the answer was lost, when the worker tries again, then it is found and not sent twice', async () => {
    const job = createStore([bench]);
    hevy.failNext('POST /v1/workouts', 'lost');
    await run(job.store);
    assert.deepEqual(job.results.at(-1), { outcome: 'retry', error: 'unavailable', notSent: false });
    assert.equal(hevy.workouts.length, 1);

    await runAgain(job);
    assert.equal(hevy.workouts.length, 1);
    assert.deepEqual(job.results.at(-1), { outcome: 'succeeded', hevyWorkoutId: 'hevy-1' });
  });

  test('Given an unclear answer and that Hevy cannot be checked, when the worker tries again, then nothing is sent', async () => {
    const job = createStore([bench]);
    hevy.failNext('POST /v1/workouts', { status: 502 });
    hevy.failNext('GET /v1/workouts/events', { status: 500 });
    await run(job.store);
    await runAgain(job);
    assert.equal(hevy.count('POST /v1/workouts'), 1);
    assert.equal(job.results.at(-1)!.outcome, 'retry');

    await runAgain(job);
    assert.equal(hevy.workouts.length, 1);
    assert.equal(job.results.at(-1)!.outcome, 'succeeded');
  });

  test('Given a custom exercise was made but the answer was lost, when the worker tries again, then the same one is used', async () => {
    const job = createStore([custom]);
    hevy.failNext('POST /v1/exercise_templates', 'lost');
    await run(job.store);
    assert.equal(hevy.workouts.length, 0);
    assert.equal(job.state.uncertainSince, null);

    await runAgain(job);
    assert.equal(hevy.templates.filter((t) => t.is_custom).length, 1);
    assert.equal(hevy.workouts.length, 1);
  });

  test('Given a mapping to an exercise that is gone from Hevy, when the workout is sent, then a new one is made', async () => {
    const job = createStore([custom]);
    job.mappings.set(custom.exerciseId, 'GONE');
    await run(job.store);
    assert.notEqual(job.mappings.get(custom.exerciseId), 'GONE');
    assert.equal(hevy.workouts.length, 1);
  });

  test('Given an exercise from the starter list, when it is sent, then the Hevy exercise with the same name is used', async () => {
    const job = createStore([{ ...bench, hevyTemplateId: 'starter-001' }]);
    await run(job.store);
    assert.equal(hevy.workouts[0].exercises[0].exercise_template_id, 'BENCH001');
    assert.equal(hevy.count('POST /v1/exercise_templates'), 0);
  });

  test('Given a workout deleted while it was prepared, when it is about to be sent, then it is not', async () => {
    const job = createStore([bench]);
    job.state.takenAway = true;
    await run(job.store);
    assert.equal(hevy.count('POST /v1/workouts'), 0);
    assert.deepEqual(job.results, []);
  });

  test('Given Hevy refuses the key or the workout, then the job has failed and the reason is a code', async () => {
    const wrongKey = createStore([bench], 'WRONG-KEY-0000000000');
    await run(wrongKey.store);
    assert.deepEqual(wrongKey.results, [{ outcome: 'failed', error: 'key_rejected', notSent: true }]);

    const refused = createStore([bench]);
    hevy.failNext('POST /v1/workouts', { status: 400 });
    await run(refused.store);
    assert.deepEqual(refused.results, [{ outcome: 'failed', error: 'workout_rejected', notSent: true }]);
  });

  test('Given the account has no room for more custom exercises, then the key is not blamed', async () => {
    const job = createStore([custom]);
    hevy.failNext('POST /v1/exercise_templates', { status: 403 });
    await run(job.store);
    assert.deepEqual(job.results, [{ outcome: 'failed', error: 'workout_rejected', notSent: false }]);
  });

  test('Given too many requests, then the job waits and nothing is uncertain', async () => {
    const job = createStore([bench]);
    hevy.failNext('POST /v1/workouts', { status: 429 });
    await run(job.store);
    assert.deepEqual(job.results, [{ outcome: 'retry', error: 'unavailable', notSent: true }]);
  });

  test('Given a workout without ticked sets, then it is left out', async () => {
    const job = createStore([]);
    await run(job.store);
    assert.deepEqual(job.results, [{ outcome: 'skipped' }]);
    assert.equal(hevy.requests.length, 0);
  });

  test('The log has no key, notes, names or text from Hevy', async () => {
    await run(createStore([bench, custom]).store);
    const failing = createStore([bench]);
    hevy.failNext('POST /v1/workouts', { status: 400 });
    await run(failing.store);
    const text = JSON.stringify([logged, failing.results]);
    for (const secret of [FAKE_KEY, 'Elbows', 'Good one', 'Bench', 'secret text']) assert.ok(!text.includes(secret), secret);
  });
});
