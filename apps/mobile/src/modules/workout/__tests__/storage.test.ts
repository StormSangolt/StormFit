import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { saveWorkout, type RepositoryDeps, type Workout } from '@/modules/workout';
import { readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { getWorkout } from '@/test/workouts';

const NOW = new Date('2026-12-10T12:00:00.000Z');
const SQUAT_ID = '00000000-0000-4000-8000-0000000000e1';

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

const workout: Workout = {
  id: '00000000-0000-4000-8000-0000000000a1',
  userId: '00000000-0000-4000-8000-000000000001',
  routineId: null,
  title: null,
  startedAt: new Date('2026-12-10T11:00:00.000Z'),
  endedAt: null,
  notes: null,
  visibility: 'followers',
  exercises: [
    {
      id: '00000000-0000-4000-8000-0000000000b1',
      exerciseId: SQUAT_ID,
      position: 0,
      notes: null,
      sets: [
        {
          id: '00000000-0000-4000-8000-0000000000c1',
          position: 0,
          setKind: 'normal',
          weightKg: 100,
          reps: 5,
          durationS: null,
          distanceM: null,
          completedAt: new Date('2026-12-10T11:05:00.000Z'),
        },
      ],
    },
  ],
};

describe('1.3 local workout storage', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => NOW, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT_ID, name: 'Barbell Squat', type: 'weight_reps' }).run();
  });

  it('Given an empty database, when I save a workout with one exercise and one set, then I can read it back unchanged', () => {
    saveWorkout(deps, workout);

    expect(getWorkout(db, workout.id)).toEqual(workout);
  });

  it('Given an empty database, when I save a workout with one exercise and one set, then the outbox has one upsert per saved row', () => {
    saveWorkout(deps, workout);

    const rows = readOutbox(db);
    expect(rows.map((r) => [r.entity, r.entityId, r.op])).toEqual([
      ['workouts.workouts', workout.id, 'upsert'],
      ['workouts.workout_exercises', workout.exercises[0]!.id, 'upsert'],
      ['workouts.sets', workout.exercises[0]!.sets[0]!.id, 'upsert'],
    ]);
    expect(JSON.parse(rows[2]!.payload)).toEqual({
      id: '00000000-0000-4000-8000-0000000000c1',
      workout_exercise_id: '00000000-0000-4000-8000-0000000000b1',
      position: 0,
      set_kind: 'normal',
      weight_kg: 100,
      reps: 5,
      duration_s: null,
      distance_m: null,
      completed_at: '2026-12-10T11:05:00.000Z',
      updated_at: '2026-12-10T12:00:00.000Z',
    });
  });

  it('Given a save that fails halfway, when the transaction rolls back, then neither data nor outbox rows are written', () => {
    const broken: Workout = {
      ...workout,
      exercises: [{ ...workout.exercises[0]!, exerciseId: 'missing-exercise' }],
    };

    expect(() => saveWorkout(deps, broken)).toThrow();
    expect(getWorkout(db, workout.id)).toBeNull();
    expect(readOutbox(db)).toEqual([]);
  });

  it('Given a saved workout, when it is saved again, then it is updated in place and not duplicated', () => {
    saveWorkout(deps, workout);
    const finished = { ...workout, endedAt: new Date('2026-12-10T12:00:00.000Z'), notes: 'Good session' };

    saveWorkout(deps, finished);

    expect(getWorkout(db, workout.id)).toEqual(finished);
  });
});
