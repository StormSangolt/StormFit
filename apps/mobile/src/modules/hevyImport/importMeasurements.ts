/** Plans and saves a parsed Hevy measurements file: one row per day, and the user's own values always win. */
import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { bodyMeasurements, type BodyMeasurementRow } from '@/db/schema';
import { importedMeasurementId, localDayKey } from '@/lib/importedIds';
import { attempt, ok, type Result } from '@/lib/result';
import { writeAndQueue } from '@/modules/sync';
import type { RepositoryDeps } from '@/modules/workout';

import { HEVY_IMPORT_ERRORS } from './errors';
import { type HevyMeasurementsFile, MEASUREMENT_COLUMNS, type MeasurementSkips } from './measurementsCsv';

export interface MeasurementsPlan {
  /** Rows to write, oldest first. */
  rows: BodyMeasurementRow[];
  /** Days that get a new row. */
  added: number;
  /** Days that have a measurement, where the file fills fields that are empty. */
  filled: number;
  /** Days where the file has nothing new. */
  alreadyImported: number;
  /** Days after today, which are left out. */
  futureDays: number;
  skipped: MeasurementSkips;
}

/** Midday of the local day, like measurements logged in the app. */
function middayOf(dayKey: string): Date {
  const [y, m, d] = dayKey.split('-').map(Number);
  return new Date(y!, m! - 1, d!, 12);
}

/**
 * What importing `file` for `userId` writes. The id follows from the user and the day in the file. A day
 * that already has a measurement keeps its row and values, and only empty fields are filled, so importing
 * the same file again writes nothing.
 */
export function planMeasurementsImport(db: AppDb, userId: string, file: HevyMeasurementsFile, now: Date): MeasurementsPlan {
  const byId = new Map<string, BodyMeasurementRow>();
  const byDay = new Map<string, BodyMeasurementRow[]>();
  for (const row of db.select().from(bodyMeasurements).where(eq(bodyMeasurements.userId, userId)).all()) {
    byId.set(row.id, row);
    const key = localDayKey(row.measuredAt);
    byDay.set(key, [...(byDay.get(key) ?? []), row]);
  }

  const plan: MeasurementsPlan = { rows: [], added: 0, filled: 0, alreadyImported: 0, futureDays: 0, skipped: file.skipped };
  const today = localDayKey(now);
  for (const { dayKey, values } of file.measurements) {
    if (dayKey > today) {
      plan.futureDays++;
      continue;
    }
    const id = importedMeasurementId(userId, dayKey);
    const imported = byId.get(id);
    // Two phones can each have logged the day: a value on any of the rows counts as measured.
    const existing = [...new Set([...(imported ? [imported] : []), ...(byDay.get(dayKey) ?? [])])];
    if (existing.length === 0) {
      plan.rows.push({ id, userId, measuredAt: middayOf(dayKey), ...values, updatedAt: now });
      plan.added++;
      continue;
    }
    const missing = MEASUREMENT_COLUMNS.filter(
      ({ field }) => values[field] !== null && existing.every((row) => row[field] === null),
    );
    if (missing.length === 0) {
      plan.alreadyImported++;
      continue;
    }
    const filled: BodyMeasurementRow = { ...existing[0]!, updatedAt: now };
    for (const { field } of missing) filled[field] = values[field];
    plan.rows.push(filled);
    plan.filled++;
  }
  return plan;
}

/** Saves the measurements with their outbox rows in one transaction. Plans again first, so nothing is added twice. */
export function importHevyMeasurements(deps: RepositoryDeps, userId: string, file: HevyMeasurementsFile): Result<MeasurementsPlan> {
  return attempt(() => {
    const plan = planMeasurementsImport(deps.db, userId, file, deps.now());
    deps.db.transaction((tx) => {
      for (const row of plan.rows) writeAndQueue(tx, deps, 'workouts.body_measurements', row);
    });
    return ok(plan);
  }, HEVY_IMPORT_ERRORS.importFailed, { flow: 'hevyImport', operation: 'importMeasurements' });
}
