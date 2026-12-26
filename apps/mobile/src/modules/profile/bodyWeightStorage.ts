/** Body weight log (#35): one weight per local day in `body_measurements`, written to SQLite and the outbox together. */
import { and, desc, eq, gte, isNotNull, lte } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { bodyMeasurements, outbox, type BodyMeasurementRow } from '@/db/schema';
import type { RepositoryDeps } from '@/lib/deps';
import { fail, ok, type Result } from '@/lib/result';
import { queueDelete, writeAndQueue } from '@/modules/sync';

import { PROFILE_ERRORS } from './errors';

// Two phones can log the same day offline; ties on measuredAt fall back to the latest edit, then id, so order is stable.
const NEWEST_FIRST = [desc(bodyMeasurements.measuredAt), desc(bodyMeasurements.updatedAt), desc(bodyMeasurements.id)] as const;

/** Lowest and highest body weight the app accepts (kg). The server allows up to 500 kg. */

export const BODY_WEIGHT_MIN_KG = 20;
export const BODY_WEIGHT_MAX_KG = 400;

export interface BodyWeightRecord {
  id: string;
  date: Date;
  weightKg: number;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

/** Midday of the local day, so the date stays the same after small time zone shifts. */
function middayOf(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
}

/** Rounds to 2 decimals, the precision Postgres stores (`numeric(6, 2)`), so local and server rows match. */
function roundBodyWeightKg(kg: number): number {
  return Math.round(kg * 100) / 100;
}

/** Checks a weight in kg against the allowed range. */
export function validateBodyWeightKg(kg: number | null | undefined): Result<number> {
  if (kg === null || kg === undefined || !Number.isFinite(kg)) return fail(PROFILE_ERRORS.bodyWeightInvalid);
  const rounded = roundBodyWeightKg(kg);
  if (rounded < BODY_WEIGHT_MIN_KG || rounded > BODY_WEIGHT_MAX_KG) return fail(PROFILE_ERRORS.bodyWeightInvalid);
  return ok(rounded);
}

/** The user's body weight entries, newest first. Rows without a weight (other measurements) are left out. */
export function listBodyWeights(db: AppDb, userId: string): BodyWeightRecord[] {
  return db
    .select({ id: bodyMeasurements.id, date: bodyMeasurements.measuredAt, weightKg: bodyMeasurements.weightKg })
    .from(bodyMeasurements)
    .where(and(eq(bodyMeasurements.userId, userId), isNotNull(bodyMeasurements.weightKg)))
    .orderBy(...NEWEST_FIRST)
    .all()
    .map((row) => ({ id: row.id, date: row.date, weightKg: row.weightKg! }));
}

/** The newest body weight entry, or null. */
export function latestBodyWeight(db: AppDb, userId: string): BodyWeightRecord | null {
  const row = db
    .select({ id: bodyMeasurements.id, date: bodyMeasurements.measuredAt, weightKg: bodyMeasurements.weightKg })
    .from(bodyMeasurements)
    .where(and(eq(bodyMeasurements.userId, userId), isNotNull(bodyMeasurements.weightKg)))
    .orderBy(...NEWEST_FIRST)
    .limit(1)
    .get();
  return row ? { id: row.id, date: row.date, weightKg: row.weightKg! } : null;
}

function emptyMeasurement(id: string, userId: string, measuredAt: Date, now: Date): BodyMeasurementRow {
  return {
    id,
    userId,
    measuredAt,
    weightKg: null,
    fatPercent: null,
    neckCm: null,
    shoulderCm: null,
    chestCm: null,
    leftBicepCm: null,
    rightBicepCm: null,
    leftForearmCm: null,
    rightForearmCm: null,
    abdomenCm: null,
    waistCm: null,
    hipsCm: null,
    leftThighCm: null,
    rightThighCm: null,
    leftCalfCm: null,
    rightCalfCm: null,
    updatedAt: now,
  };
}

/**
 * Logs a body weight (kg) for a local day. One entry per day: logging the same
 * day again updates that day's row (same id). The row and its outbox upsert are
 * written in one transaction, so it works offline and syncs later.
 */
export function logBodyWeight(
  deps: RepositoryDeps,
  userId: string,
  input: { date: Date; weightKg: number | null | undefined },
): Result<{ id: string }> {
  const weight = validateBodyWeightKg(input.weightKg);
  if (!weight.ok) return weight;
  const now = deps.now();
  if (startOfDay(input.date).getTime() > endOfDay(now).getTime()) return fail(PROFILE_ERRORS.bodyWeightFutureDate);

  return deps.db.transaction((tx): Result<{ id: string }> => {
    const sameDay = tx
      .select()
      .from(bodyMeasurements)
      .where(
        and(
          eq(bodyMeasurements.userId, userId),
          gte(bodyMeasurements.measuredAt, startOfDay(input.date)),
          lte(bodyMeasurements.measuredAt, endOfDay(input.date)),
        ),
      )
      .orderBy(...NEWEST_FIRST)
      .limit(1)
      .get();
    const base = sameDay ?? emptyMeasurement(deps.newId(), userId, middayOf(input.date), now);
    const row: BodyMeasurementRow = { ...base, weightKg: weight.value, updatedAt: now };
    writeAndQueue(tx, deps, 'workouts.body_measurements', row);
    return ok({ id: row.id });
  });
}

const META_FIELDS = new Set<keyof BodyMeasurementRow>(['id', 'userId', 'measuredAt', 'updatedAt', 'weightKg']);

const hasOtherMeasurements = (row: BodyMeasurementRow): boolean =>
  (Object.keys(row) as (keyof BodyMeasurementRow)[]).some((k) => !META_FIELDS.has(k) && row[k] !== null);

/** Removes the local row and queues the server delete (which writes a tombstone). */
function deleteRow(tx: Parameters<typeof queueDelete>[0], deps: RepositoryDeps, userId: string, id: string): void {
  tx.delete(outbox).where(eq(outbox.entityId, id)).run();
  tx.delete(bodyMeasurements).where(eq(bodyMeasurements.id, id)).run();
  queueDelete(tx, deps, userId, 'workouts.body_measurements', id);
}

function listOtherMeasurements(db: Pick<AppDb, 'select'>, userId: string): BodyMeasurementRow[] {
  return db.select().from(bodyMeasurements).where(eq(bodyMeasurements.userId, userId)).all().filter(hasOtherMeasurements);
}

/** How many entries have fat percentage or body measurements, which only an import adds (#376). */
export const countOtherMeasurements = (db: AppDb, userId: string): number => listOtherMeasurements(db, userId).length;

/** Deletes fat percentage and body measurements from every entry (#376). Weights stay. */
export function deleteOtherMeasurements(deps: RepositoryDeps, userId: string): Result {
  return deps.db.transaction((tx): Result => {
    for (const row of listOtherMeasurements(tx, userId)) {
      if (row.weightKg === null) deleteRow(tx, deps, userId, row.id);
      else writeAndQueue(tx, deps, 'workouts.body_measurements', { ...emptyMeasurement(row.id, userId, row.measuredAt, deps.now()), weightKg: row.weightKg });
    }
    return ok();
  });
}

/**
 * Deletes a body weight entry. A row with other measurements (imported from Hevy, #60) only loses its
 * weight; otherwise the local row is removed and the server delete queued (which writes a tombstone).
 */
export function deleteBodyWeight(deps: RepositoryDeps, userId: string, id: string): Result {
  return deps.db.transaction((tx): Result => {
    const own = tx
      .select()
      .from(bodyMeasurements)
      .where(and(eq(bodyMeasurements.id, id), eq(bodyMeasurements.userId, userId)))
      .get();
    if (!own) return fail(PROFILE_ERRORS.bodyWeightNotFound);
    if (hasOtherMeasurements(own)) {
      writeAndQueue(tx, deps, 'workouts.body_measurements', { ...own, weightKg: null, updatedAt: deps.now() });
      return ok();
    }
    deleteRow(tx, deps, userId, id);
    return ok();
  });
}
