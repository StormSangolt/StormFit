import { eq } from 'drizzle-orm';

import { routines } from '@/db/schema';
import {
  ENTITIES,
  fromRemoteRow,
  readOutbox,
  SYNCED_ENTITIES,
  toRemoteRow,
  writeAndQueue,
  type SyncedEntity,
  type SyncedRow,
} from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const ROUTINE = '00000000-0000-4000-8000-000000000101';
const ROUTINE_EXERCISE = '00000000-0000-4000-8000-000000000102';
const WORKOUT = '00000000-0000-4000-8000-000000000201';
const WORKOUT_EXERCISE = '00000000-0000-4000-8000-000000000202';
const SET = '00000000-0000-4000-8000-000000000203';
const MEASUREMENT = '00000000-0000-4000-8000-000000000301';
const BENCH = 'fee12acb-75aa-5991-ad21-fc490ba2b131';
const T0 = new Date('2026-12-14T17:00:00.000Z');
const T1 = new Date('2026-12-14T17:30:00.000Z');
const T2 = new Date('2026-12-14T17:45:00.000Z');

function roundTrip<E extends SyncedEntity>(entity: E, row: SyncedRow<E>): Record<string, unknown> {
  const remote = toRemoteRow(entity, row);
  expect(fromRemoteRow(entity, remote)).toEqual(row);
  return remote;
}

describe('Sync entity mapping', () => {
  test('Given a local row of every synced entity, when it goes to an outbox payload and back on pull, then all values and dates round-trip', () => {
    const routine = roundTrip('workouts.routines', {
      id: ROUTINE,
      ownerId: USER,
      name: 'Push A',
      templateDayId: 'push',
      createdAt: T0,
      updatedAt: T1,
    });
    expect(routine).toMatchObject({ id: ROUTINE, owner_id: USER, name: 'Push A', template_day_id: 'push', is_template: false, created_at: T0.toISOString() });

    roundTrip('workouts.routine_exercises', {
      id: ROUTINE_EXERCISE,
      routineId: ROUTINE,
      exerciseId: BENCH,
      position: 0,
      targetSets: 3,
      targetRepsMin: 6,
      targetRepsMax: 8,
      updatedAt: T1,
    });

    roundTrip('workouts.workouts', {
      id: WORKOUT,
      userId: USER,
      routineId: ROUTINE,
      title: 'Push day',
      startedAt: T0,
      endedAt: T2,
      notes: 'Felt strong',
      visibility: 'private',
      updatedAt: T1,
    });

    roundTrip('workouts.workout_exercises', {
      id: WORKOUT_EXERCISE,
      workoutId: WORKOUT,
      exerciseId: BENCH,
      position: 1,
      notes: 'Slow eccentric',
      targetSets: 3,
      targetRepsMin: 6,
      targetRepsMax: 8,
      updatedAt: T1,
    });

    const set = roundTrip('workouts.sets', {
      id: SET,
      workoutExerciseId: WORKOUT_EXERCISE,
      position: 0,
      setKind: 'drop',
      weightKg: 82.5,
      reps: 8,
      durationS: null,
      distanceM: null,
      completedAt: T2,
      updatedAt: T1,
    });
    expect(set).toMatchObject({ workout_exercise_id: WORKOUT_EXERCISE, set_kind: 'drop', weight_kg: 82.5, completed_at: T2.toISOString() });

    const measurement = roundTrip('workouts.body_measurements', {
      id: MEASUREMENT,
      userId: USER,
      measuredAt: T0,
      weightKg: 79.5,
      fatPercent: 14.2,
      neckCm: 38,
      shoulderCm: 120,
      chestCm: 102,
      leftBicepCm: 36.5,
      rightBicepCm: 36.75,
      leftForearmCm: 29,
      rightForearmCm: 29.25,
      abdomenCm: 84,
      waistCm: 81.5,
      hipsCm: 96,
      leftThighCm: 58,
      rightThighCm: 58.25,
      leftCalfCm: 38,
      rightCalfCm: 38,
      updatedAt: T1,
    });
    expect(measurement).toMatchObject({
      id: MEASUREMENT,
      user_id: USER,
      measured_at: T0.toISOString(),
      weight_kg: 79.5,
      fat_percent: 14.2,
      waist_cm: 81.5,
      updated_at: T1.toISOString(),
    });
  });

  test('Given a remote row missing a required field or with an unknown enum, when parsed, then required rows are rejected and enums fall back', () => {
    const baseWorkout = {
      id: WORKOUT,
      user_id: USER,
      routine_id: null,
      title: null,
      started_at: T0.toISOString(),
      ended_at: null,
      notes: null,
      updated_at: T1.toISOString(),
    };
    expect(fromRemoteRow('workouts.workouts', { ...baseWorkout, started_at: null })).toBeNull();
    expect(fromRemoteRow('workouts.workouts', { ...baseWorkout, id: '' })).toBeNull();
    expect(fromRemoteRow('workouts.workouts', { ...baseWorkout, visibility: 'secret' })).toMatchObject({ visibility: 'followers' });

    const baseSet = {
      id: SET,
      workout_exercise_id: WORKOUT_EXERCISE,
      position: 0,
      set_kind: 'normal',
      weight_kg: null,
      reps: 8,
      duration_s: null,
      distance_m: null,
      completed_at: null,
      updated_at: T1.toISOString(),
    };
    expect(fromRemoteRow('workouts.sets', { ...baseSet, workout_exercise_id: null })).toBeNull();
    expect(fromRemoteRow('workouts.sets', { ...baseSet, set_kind: 'unknown' })).toMatchObject({ setKind: 'normal' });

    const baseMeasurement = {
      id: MEASUREMENT,
      user_id: USER,
      measured_at: T0.toISOString(),
      weight_kg: '80.50',
      updated_at: T1.toISOString(),
    };
    expect(fromRemoteRow('workouts.body_measurements', { ...baseMeasurement, measured_at: null })).toBeNull();
    expect(fromRemoteRow('workouts.body_measurements', { ...baseMeasurement, user_id: '' })).toBeNull();
    expect(fromRemoteRow('workouts.body_measurements', baseMeasurement)).toMatchObject({
      id: MEASUREMENT,
      userId: USER,
      measuredAt: T0,
      weightKg: 80.5,
      waistCm: null,
      updatedAt: T1,
    });
  });

  test('Given the synced entities, when ordered for push, then every parent comes before its children', () => {
    for (const entity of SYNCED_ENTITIES) {
      const parent = ENTITIES[entity].parent;
      if (!parent) continue;
      expect(SYNCED_ENTITIES.indexOf(parent.entity)).toBeLessThan(SYNCED_ENTITIES.indexOf(entity));
    }
  });

  test('Given a local row, when written with writeAndQueue, then SQLite and the outbox hold it from the same entity description', async () => {
    const db = await createTestDb();
    const row: SyncedRow<'workouts.routines'> = {
      id: ROUTINE,
      ownerId: USER,
      name: 'Push A',
      templateDayId: 'push',
      createdAt: T0,
      updatedAt: T1,
    };
    const deps = { now: () => T2, newId: () => '00000000-0000-4000-8000-000000000999' };

    db.transaction((tx) => writeAndQueue(tx, deps, 'workouts.routines', row));

    expect(db.select().from(routines).where(eq(routines.id, ROUTINE)).get()).toEqual(row);
    const [queued] = readOutbox(db);
    expect(queued).toMatchObject({ entity: 'workouts.routines', entityId: ROUTINE, op: 'upsert', createdAt: T2 });
    expect(JSON.parse(queued!.payload)).toEqual(toRemoteRow('workouts.routines', row));
  });
});
