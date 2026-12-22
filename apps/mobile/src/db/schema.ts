import { sql } from 'drizzle-orm';
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Local write-ahead queue. Every user write goes to its own table AND gets a
 * row here, in the same transaction. The sync module drains it when online
 * (upsert on the client-generated UUID, so retries are safe).
 */
export const outbox = sqliteTable(
  'outbox',
  {
    id: text('id').primaryKey(),
    /**
     * The user who made the change. Only that user's session may send it: sent as
     * someone else, a delete hits 0 rows and an upsert is refused by RLS. Null only
     * for rows queued before this column whose owner could not be found; pull claims
     * them for the user whose server data has the row.
     */
    userId: text('user_id'),
    /**
     * Queue order: increases with every row queued (`enqueue` in the sync
     * module). Unique, so rows queued in the same millisecond still have a
     * fixed order. Sync reads rows by `seq` (`readOutbox`), never by `created_at`.
     * The default 0 only exists for the migration; `enqueue` always sets it.
     */
    seq: integer('seq').notNull().default(0),
    /** Remote table, e.g. `workouts.workouts`. */
    entity: text('entity').notNull(),
    entityId: text('entity_id').notNull(),
    op: text('op', { enum: ['upsert', 'delete'] }).notNull(),
    /** JSON snapshot of the row at write time. */
    payload: text('payload').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    /** Earliest time sync should retry this row after a failure; null means due now. */
    nextRetryAt: integer('next_retry_at', { mode: 'timestamp_ms' }),
  },
  (t) => [uniqueIndex('outbox_seq_idx').on(t.seq), index('outbox_entity_idx').on(t.entity, t.entityId)],
);

export type OutboxRow = typeof outbox.$inferSelect;
export type NewOutboxRow = typeof outbox.$inferInsert;

/*
 * Workout data, mirroring the `workouts` schema in Postgres.
 * Local conventions: UUIDs as text, timestamps as epoch ms, Postgres arrays as JSON text.
 */

/** Same set types as Hevy's exercise templates. */
export const exerciseTypes = [
  'weight_reps',
  'reps_only',
  'bodyweight_weighted',
  'bodyweight_assisted',
  'duration',
  'distance_duration',
  'short_distance_weight',
  'floors_duration',
  'steps_duration',
] as const;
export type ExerciseType = (typeof exerciseTypes)[number];

export const setKinds = ['normal', 'warmup', 'drop', 'failure'] as const;
export type SetKind = (typeof setKinds)[number];

export const visibilities = ['public', 'followers', 'private'] as const;
export type Visibility = (typeof visibilities)[number];

/** Library exercises (seeded locally) and the user's own custom exercises. */
export const exercises = sqliteTable(
  'exercises',
  {
    id: text('id').primaryKey(),
    /** Hevy's `exercise_template_id` for library exercises; null for custom ones. */
    hevyTemplateId: text('hevy_template_id').unique(),
    name: text('name').notNull(),
    type: text('type', { enum: exerciseTypes }).notNull(),
    primaryMuscles: text('primary_muscles', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
    secondaryMuscles: text('secondary_muscles', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
    equipment: text('equipment'),
    imageUrls: text('image_urls', { mode: 'json' }).$type<string[]>().notNull().default(sql`'[]'`),
    defaultRestSec: integer('default_rest_sec').notNull().default(90),
    isCustom: integer('is_custom', { mode: 'boolean' }).notNull().default(false),
    ownerId: text('owner_id'),
    /** Set on the user's own exercises, which sync; null for library rows. */
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }),
  },
  (t) => [index('exercises_name_idx').on(t.name)],
);

export const workouts = sqliteTable(
  'workouts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    routineId: text('routine_id'),
    title: text('title'),
    startedAt: integer('started_at', { mode: 'timestamp_ms' }).notNull(),
    endedAt: integer('ended_at', { mode: 'timestamp_ms' }),
    notes: text('notes'),
    visibility: text('visibility', { enum: visibilities }).notNull().default('followers'),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('workouts_user_started_idx').on(t.userId, t.startedAt)],
);

export const workoutExercises = sqliteTable(
  'workout_exercises',
  {
    id: text('id').primaryKey(),
    workoutId: text('workout_id')
      .notNull()
      .references(() => workouts.id, { onDelete: 'cascade' }),
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    position: integer('position').notNull(),
    notes: text('notes'),
    /** The routine's goal, copied when the workout starts; null without a rep target. */
    targetSets: integer('target_sets'),
    targetRepsMin: integer('target_reps_min'),
    targetRepsMax: integer('target_reps_max'),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('workout_exercises_workout_idx').on(t.workoutId), index('workout_exercises_exercise_idx').on(t.exerciseId)],
);

export const sets = sqliteTable(
  'sets',
  {
    id: text('id').primaryKey(),
    workoutExerciseId: text('workout_exercise_id')
      .notNull()
      .references(() => workoutExercises.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    setKind: text('set_kind', { enum: setKinds }).notNull().default('normal'),
    weightKg: real('weight_kg'),
    reps: integer('reps'),
    durationS: integer('duration_s'),
    distanceM: real('distance_m'),
    completedAt: integer('completed_at', { mode: 'timestamp_ms' }),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('sets_workout_exercise_idx').on(t.workoutExerciseId)],
);

export type ExerciseRow = typeof exercises.$inferSelect;
export type WorkoutRow = typeof workouts.$inferSelect;
export type WorkoutExerciseRow = typeof workoutExercises.$inferSelect;
export type SetRow = typeof sets.$inferSelect;

/** Small local key/value store for app bookkeeping (e.g. which exercise list is seeded). */
export const appMeta = sqliteTable('app_meta', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/**
 * The user's rest time per exercise. No row means the rest timer is off for
 * that exercise. Local preference for now; synced with the profile later.
 */
export const exerciseRest = sqliteTable(
  'exercise_rest',
  {
    userId: text('user_id').notNull(),
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    restSec: integer('rest_sec').notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.exerciseId] })],
);

/**
 * Routines: the user's templates for a workout (name, exercises in order,
 * number of sets). Rest time is not stored here: it belongs to the user and
 * the exercise (`exercise_rest`) and is the same in every routine.
 */
export const routines = sqliteTable(
  'routines',
  {
    id: text('id').primaryKey(),
    ownerId: text('owner_id').notNull(),
    name: text('name').notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('routines_owner_idx').on(t.ownerId)],
);

export const routineExercises = sqliteTable(
  'routine_exercises',
  {
    id: text('id').primaryKey(),
    routineId: text('routine_id')
      .notNull()
      .references(() => routines.id, { onDelete: 'cascade' }),
    exerciseId: text('exercise_id')
      .notNull()
      .references(() => exercises.id),
    position: integer('position').notNull(),
    targetSets: integer('target_sets').notNull(),
    /** Optional rep target, e.g. 6–8 (min 6, max 8) or 8 (both 8). Both null without a target. */
    targetRepsMin: integer('target_reps_min'),
    targetRepsMax: integer('target_reps_max'),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('routine_exercises_routine_idx').on(t.routineId)],
);

export type RoutineRow = typeof routines.$inferSelect;
export type RoutineExerciseRow = typeof routineExercises.$inferSelect;

/**
 * Body measurements (bodyweight and optional body-composition / circumference
 * metrics matching Hevy's export). Empty/unmeasured fields are null, never 0.
 * Synced with `workouts.body_measurements`.
 */
export const bodyMeasurements = sqliteTable(
  'body_measurements',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    measuredAt: integer('measured_at', { mode: 'timestamp_ms' }).notNull(),
    weightKg: real('weight_kg'),
    fatPercent: real('fat_percent'),
    neckCm: real('neck_cm'),
    shoulderCm: real('shoulder_cm'),
    chestCm: real('chest_cm'),
    leftBicepCm: real('left_bicep_cm'),
    rightBicepCm: real('right_bicep_cm'),
    leftForearmCm: real('left_forearm_cm'),
    rightForearmCm: real('right_forearm_cm'),
    abdomenCm: real('abdomen_cm'),
    waistCm: real('waist_cm'),
    hipsCm: real('hips_cm'),
    leftThighCm: real('left_thigh_cm'),
    rightThighCm: real('right_thigh_cm'),
    leftCalfCm: real('left_calf_cm'),
    rightCalfCm: real('right_calf_cm'),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (t) => [index('body_measurements_user_measured_idx').on(t.userId, t.measuredAt)],
);

export type BodyMeasurementRow = typeof bodyMeasurements.$inferSelect;
