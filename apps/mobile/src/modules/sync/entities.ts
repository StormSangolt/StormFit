/** The synced entities in push order and how each maps between the local table and the server row. */
import type { AnySQLiteColumn, SQLiteTable } from 'drizzle-orm/sqlite-core';

import {
  bodyMeasurements,
  exercises,
  exerciseTypes,
  routineExercises,
  routines,
  setKinds,
  sets,
  visibilities,
  workoutExercises,
  workouts,
  type ExerciseType,
  type SetKind,
  type Visibility,
} from '@/db/schema';

/**
 * Synced entities, parents first. Upserts in one window are sent in this
 * order, so a set never arrives before its workout.
 * Of the exercises, only the user's own are queued and pulled; the library is not (#26).
 */
export const SYNCED_ENTITIES = [
  'workouts.exercises',
  'workouts.routines',
  'workouts.routine_exercises',
  'workouts.workouts',
  'workouts.workout_exercises',
  'workouts.sets',
  'workouts.body_measurements',
] as const;

export type SyncedEntity = (typeof SYNCED_ENTITIES)[number];

export interface EntityRowMap {
  'workouts.exercises': typeof exercises.$inferSelect;
  'workouts.routines': typeof routines.$inferSelect;
  'workouts.routine_exercises': typeof routineExercises.$inferSelect;
  'workouts.workouts': typeof workouts.$inferSelect;
  'workouts.workout_exercises': typeof workoutExercises.$inferSelect;
  'workouts.sets': typeof sets.$inferSelect;
  'workouts.body_measurements': typeof bodyMeasurements.$inferSelect;
}

/** A full local (SQLite/Drizzle) row for one synced entity. */
export type SyncedRow<E extends SyncedEntity> = EntityRowMap[E];

/** A remote row parsed into local column names. Every entity has an id and updatedAt. */
export type ParsedRow = Record<string, unknown> & { id: string; updatedAt: Date };

export type SnapshotKey = 'exercises' | 'routines' | 'routineExercises' | 'workouts' | 'workoutExercises' | 'sets' | 'bodyMeasurements';

type FieldKind = 'string' | 'number' | 'date' | 'boolean' | 'stringList' | 'exerciseType' | 'visibility' | 'setKind';

export interface EntityField {
  /** Property on the local Drizzle row. */
  local: string;
  /** Column on the Postgres table. */
  remote: string;
  /** How the value converts between the two sides. */
  kind: FieldKind;
  /** Reject a remote row on pull when this field is missing or invalid. */
  required?: boolean;
}

export interface EntityDefinition {
  /** Local SQLite table (Drizzle). */
  table: SQLiteTable;
  /** Primary key column, for the local upsert. */
  idColumn: AnySQLiteColumn;
  /** Which list in `RemoteSnapshot` carries this entity's rows. */
  snapshotKey: SnapshotKey;
  /** Columns mapped both ways: local row -> outbox payload, remote row -> local row. */
  fields: readonly EntityField[];
  /** Remote columns with no local counterpart, sent with every upsert (e.g. `is_template`). */
  remoteConstants?: Readonly<Record<string, unknown>>;
  /** Local owner property; pull keeps only rows where it equals the signed-in user. */
  ownerField?: string;
  /** Parent that must exist locally before a child row is applied on pull. */
  parent?: { entity: SyncedEntity; field: string };
  /** Local property naming the exercise; pull skips rows with an unknown exercise. */
  exerciseField?: string;
  /** Field in `PullResult` that counts applied rows from this entity. */
  countKey?: 'routines' | 'workouts' | 'sets' | 'bodyMeasurements';
}

/**
 * One description per synced entity. Outbox payloads, pull parsing, requeue,
 * stale-upsert pruning and push order all read from here, so a new synced
 * column or table is added in one place (plus its migration).
 */
export const ENTITIES: Record<SyncedEntity, EntityDefinition> = {
  'workouts.exercises': {
    table: exercises,
    idColumn: exercises.id,
    snapshotKey: 'exercises',
    ownerField: 'ownerId',
    fields: [
      { local: 'id', remote: 'id', kind: 'string', required: true },
      { local: 'ownerId', remote: 'owner_id', kind: 'string', required: true },
      { local: 'isCustom', remote: 'is_custom', kind: 'boolean' },
      { local: 'hevyTemplateId', remote: 'hevy_template_id', kind: 'string' },
      { local: 'name', remote: 'name', kind: 'string', required: true },
      { local: 'type', remote: 'type', kind: 'exerciseType', required: true },
      { local: 'primaryMuscles', remote: 'primary_muscles', kind: 'stringList' },
      { local: 'secondaryMuscles', remote: 'secondary_muscles', kind: 'stringList' },
      { local: 'equipment', remote: 'equipment', kind: 'string' },
      { local: 'imageUrls', remote: 'image_urls', kind: 'stringList' },
      { local: 'defaultRestSec', remote: 'default_rest_sec', kind: 'number', required: true },
      { local: 'updatedAt', remote: 'updated_at', kind: 'date', required: true },
    ],
  },
  'workouts.routines': {
    table: routines,
    idColumn: routines.id,
    snapshotKey: 'routines',
    ownerField: 'ownerId',
    countKey: 'routines',
    fields: [
      { local: 'id', remote: 'id', kind: 'string', required: true },
      { local: 'ownerId', remote: 'owner_id', kind: 'string', required: true },
      { local: 'name', remote: 'name', kind: 'string', required: true },
      { local: 'templateDayId', remote: 'template_day_id', kind: 'string' },
      { local: 'createdAt', remote: 'created_at', kind: 'date', required: true },
      { local: 'updatedAt', remote: 'updated_at', kind: 'date', required: true },
    ],
    remoteConstants: { is_template: false },
  },
  'workouts.routine_exercises': {
    table: routineExercises,
    idColumn: routineExercises.id,
    snapshotKey: 'routineExercises',
    parent: { entity: 'workouts.routines', field: 'routineId' },
    exerciseField: 'exerciseId',
    fields: [
      { local: 'id', remote: 'id', kind: 'string', required: true },
      { local: 'routineId', remote: 'routine_id', kind: 'string', required: true },
      { local: 'exerciseId', remote: 'exercise_id', kind: 'string', required: true },
      { local: 'position', remote: 'position', kind: 'number', required: true },
      { local: 'targetSets', remote: 'target_sets', kind: 'number', required: true },
      { local: 'targetRepsMin', remote: 'target_reps_min', kind: 'number' },
      { local: 'targetRepsMax', remote: 'target_reps_max', kind: 'number' },
      { local: 'updatedAt', remote: 'updated_at', kind: 'date', required: true },
    ],
  },
  'workouts.workouts': {
    table: workouts,
    idColumn: workouts.id,
    snapshotKey: 'workouts',
    ownerField: 'userId',
    countKey: 'workouts',
    fields: [
      { local: 'id', remote: 'id', kind: 'string', required: true },
      { local: 'userId', remote: 'user_id', kind: 'string', required: true },
      { local: 'routineId', remote: 'routine_id', kind: 'string' },
      { local: 'title', remote: 'title', kind: 'string' },
      { local: 'startedAt', remote: 'started_at', kind: 'date', required: true },
      { local: 'endedAt', remote: 'ended_at', kind: 'date' },
      { local: 'notes', remote: 'notes', kind: 'string' },
      { local: 'visibility', remote: 'visibility', kind: 'visibility' },
      { local: 'updatedAt', remote: 'updated_at', kind: 'date', required: true },
    ],
  },
  'workouts.workout_exercises': {
    table: workoutExercises,
    idColumn: workoutExercises.id,
    snapshotKey: 'workoutExercises',
    parent: { entity: 'workouts.workouts', field: 'workoutId' },
    exerciseField: 'exerciseId',
    fields: [
      { local: 'id', remote: 'id', kind: 'string', required: true },
      { local: 'workoutId', remote: 'workout_id', kind: 'string', required: true },
      { local: 'exerciseId', remote: 'exercise_id', kind: 'string', required: true },
      { local: 'position', remote: 'position', kind: 'number', required: true },
      { local: 'notes', remote: 'notes', kind: 'string' },
      { local: 'targetSets', remote: 'target_sets', kind: 'number' },
      { local: 'targetRepsMin', remote: 'target_reps_min', kind: 'number' },
      { local: 'targetRepsMax', remote: 'target_reps_max', kind: 'number' },
      { local: 'updatedAt', remote: 'updated_at', kind: 'date', required: true },
    ],
  },
  'workouts.sets': {
    table: sets,
    idColumn: sets.id,
    snapshotKey: 'sets',
    parent: { entity: 'workouts.workout_exercises', field: 'workoutExerciseId' },
    countKey: 'sets',
    fields: [
      { local: 'id', remote: 'id', kind: 'string', required: true },
      { local: 'workoutExerciseId', remote: 'workout_exercise_id', kind: 'string', required: true },
      { local: 'position', remote: 'position', kind: 'number', required: true },
      { local: 'setKind', remote: 'set_kind', kind: 'setKind' },
      { local: 'weightKg', remote: 'weight_kg', kind: 'number' },
      { local: 'reps', remote: 'reps', kind: 'number' },
      { local: 'durationS', remote: 'duration_s', kind: 'number' },
      { local: 'distanceM', remote: 'distance_m', kind: 'number' },
      { local: 'completedAt', remote: 'completed_at', kind: 'date' },
      { local: 'updatedAt', remote: 'updated_at', kind: 'date', required: true },
    ],
  },
  'workouts.body_measurements': {
    table: bodyMeasurements,
    idColumn: bodyMeasurements.id,
    snapshotKey: 'bodyMeasurements',
    ownerField: 'userId',
    countKey: 'bodyMeasurements',
    fields: [
      { local: 'id', remote: 'id', kind: 'string', required: true },
      { local: 'userId', remote: 'user_id', kind: 'string', required: true },
      { local: 'measuredAt', remote: 'measured_at', kind: 'date', required: true },
      { local: 'weightKg', remote: 'weight_kg', kind: 'number' },
      { local: 'fatPercent', remote: 'fat_percent', kind: 'number' },
      { local: 'neckCm', remote: 'neck_cm', kind: 'number' },
      { local: 'shoulderCm', remote: 'shoulder_cm', kind: 'number' },
      { local: 'chestCm', remote: 'chest_cm', kind: 'number' },
      { local: 'leftBicepCm', remote: 'left_bicep_cm', kind: 'number' },
      { local: 'rightBicepCm', remote: 'right_bicep_cm', kind: 'number' },
      { local: 'leftForearmCm', remote: 'left_forearm_cm', kind: 'number' },
      { local: 'rightForearmCm', remote: 'right_forearm_cm', kind: 'number' },
      { local: 'abdomenCm', remote: 'abdomen_cm', kind: 'number' },
      { local: 'waistCm', remote: 'waist_cm', kind: 'number' },
      { local: 'hipsCm', remote: 'hips_cm', kind: 'number' },
      { local: 'leftThighCm', remote: 'left_thigh_cm', kind: 'number' },
      { local: 'rightThighCm', remote: 'right_thigh_cm', kind: 'number' },
      { local: 'leftCalfCm', remote: 'left_calf_cm', kind: 'number' },
      { local: 'rightCalfCm', remote: 'right_calf_cm', kind: 'number' },
      { local: 'updatedAt', remote: 'updated_at', kind: 'date', required: true },
    ],
  },
};

export function isSyncedEntity(entity: string): entity is SyncedEntity {
  return (SYNCED_ENTITIES as readonly string[]).includes(entity);
}

/** The remote (Postgres) column name for a local property, e.g. `workouts.workouts`, `routineId` -> `routine_id`. */
export function remoteColumn(entity: SyncedEntity, localField: string): string {
  const field = ENTITIES[entity].fields.find((f) => f.local === localField);
  if (!field) throw new Error(`No remote column for ${entity}.${localField}`);
  return field.remote;
}

const asString = (value: unknown): string | null => (value === null || value === undefined ? null : String(value));

const asNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
};

const asDate = (value: unknown): Date | null => {
  if (value === null || value === undefined) return null;
  const d = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
};

const asEnum = <T extends string>(value: unknown, values: readonly T[], fallback: T): T => {
  const s = value === null || value === undefined ? '' : String(value);
  return (values as readonly string[]).includes(s) ? (s as T) : fallback;
};

/** Local row -> outbox payload in the remote (Postgres) shape: snake_case, ISO dates. */
export function toRemoteRow<E extends SyncedEntity>(entity: E, local: SyncedRow<E>): Record<string, unknown> {
  const def = ENTITIES[entity];
  const values = local as unknown as Record<string, unknown>;
  const row: Record<string, unknown> = {};
  for (const field of def.fields) {
    const value = values[field.local];
    row[field.remote] = field.kind === 'date' && value instanceof Date ? value.toISOString() : value;
  }
  return { ...row, ...def.remoteConstants };
}

/** Remote row -> local row, or null when a required field is missing or invalid. */
export function fromRemoteRow(entity: SyncedEntity, raw: Record<string, unknown>): ParsedRow | null {
  const row: Record<string, unknown> = {};
  for (const field of ENTITIES[entity].fields) {
    const rawValue = raw[field.remote];
    let value: string | number | boolean | string[] | Date | null;
    switch (field.kind) {
      case 'date':
        value = asDate(rawValue);
        if (field.required && value === null) return null;
        break;
      case 'number':
        value = asNumber(rawValue);
        if (field.required && value === null) return null;
        break;
      case 'boolean':
        value = rawValue === true;
        break;
      case 'stringList':
        value = Array.isArray(rawValue) ? rawValue.map(String) : [];
        break;
      case 'exerciseType':
        value = (exerciseTypes as readonly unknown[]).includes(rawValue) ? (rawValue as ExerciseType) : null;
        if (field.required && value === null) return null;
        break;
      case 'visibility':
        value = asEnum<Visibility>(rawValue, visibilities, 'followers');
        break;
      case 'setKind':
        value = asEnum<SetKind>(rawValue, setKinds, 'normal');
        break;
      default:
        value = asString(rawValue);
        if (field.required && !value) return null;
        break;
    }
    row[field.local] = value;
  }
  return row as ParsedRow;
}
