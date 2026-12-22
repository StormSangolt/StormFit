/**
 * Reads Hevy's measurements export (measurements.csv): one row per date with body weight, fat percent
 * and circumferences. Several rows on one day become one, since the app keeps one measurement per day.
 */
import type { BodyMeasurementRow } from '@/db/schema';
import { fail, ok, type Result } from '@/lib/result';

import { parseCsv } from './csv';
import { HEVY_IMPORT_ERRORS } from './errors';
import { LB_IN_KG, num, parseSourceTime } from './hevyCsv';

const INCH_IN_CM = 2.54;

interface Column {
  field: MeasurementField;
  /** Header names and what to multiply by to get the stored unit. The first one with a value is used. */
  names: readonly (readonly [name: string, factor: number])[];
  /** The highest value the server accepts; every value must also be above 0. */
  max: number;
}

export type MeasurementField = Exclude<keyof BodyMeasurementRow, 'id' | 'userId' | 'measuredAt' | 'updatedAt'>;
export type MeasurementValues = Record<MeasurementField, number | null>;

const cm = (field: MeasurementField, name: string): Column => ({
  field,
  names: [[`${name}_cm`, 1], [`${name}_in`, INCH_IN_CM]],
  max: 300,
});

export const MEASUREMENT_COLUMNS: readonly Column[] = [
  { field: 'weightKg', names: [['weight_kg', 1], ['weight_lbs', LB_IN_KG]], max: 500 },
  { field: 'fatPercent', names: [['fat_percent', 1]], max: 100 },
  cm('neckCm', 'neck'),
  cm('shoulderCm', 'shoulder'),
  cm('chestCm', 'chest'),
  cm('leftBicepCm', 'left_bicep'),
  cm('rightBicepCm', 'right_bicep'),
  cm('leftForearmCm', 'left_forearm'),
  cm('rightForearmCm', 'right_forearm'),
  cm('abdomenCm', 'abdomen'),
  cm('waistCm', 'waist'),
  cm('hipsCm', 'hips'),
  cm('leftThighCm', 'left_thigh'),
  cm('rightThighCm', 'right_thigh'),
  cm('leftCalfCm', 'left_calf'),
  cm('rightCalfCm', 'right_calf'),
];

export interface HevyMeasurement {
  /** The day as written in the file, YYYY-MM-DD: the same in any time zone. */
  dayKey: string;
  values: MeasurementValues;
}

export interface MeasurementSkips {
  /** Rows whose date could not be read. */
  badDates: number;
  /** Rows without any value. */
  emptyRows: number;
  /** Negative or too large numbers, which could never be synced. */
  invalidValues: number;
  /** Rows put together with another row on the same day. */
  mergedRows: number;
}

export interface HevyMeasurementsFile {
  measurements: HevyMeasurement[];
  skipped: MeasurementSkips;
}

/** «2026-12-01» from a Hevy time, an ISO time or a date without a time. Null if unreadable. */
function parseDayKey(value: string): string | null {
  const text = value.trim();
  const dateOnly = !/\d[:.]\d{2}/.test(text);
  // Midday, so a zone in the text or a DST change never moves the day.
  const time = parseSourceTime(dateOnly ? (/^\d{4}-/.test(text) ? `${text}T12:00` : `${text}, 12:00`) : text);
  if (!time) return null;
  return /[Zz]$|[+-]\d{2}:?\d{2}$/.test(text) && !dateOnly ? text.slice(0, 10) : time.wallClock.slice(0, 10);
}

/** Two decimals, the precision Postgres stores. */
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Parses the CSV text of a Hevy measurements export, oldest day first. Fails only when the file is something else. */
export function parseHevyMeasurementsCsv(text: string): Result<HevyMeasurementsFile> {
  const [header, ...rows] = parseCsv(text);
  const columns = new Map((header ?? []).map((name, i) => [name.trim().toLowerCase(), i]));
  const known = MEASUREMENT_COLUMNS.some((c) => c.names.some(([name]) => columns.has(name)));
  if (!columns.has('date') || !known) return fail(HEVY_IMPORT_ERRORS.notHevyCsv);

  const skipped: MeasurementSkips = { badDates: 0, emptyRows: 0, invalidValues: 0, mergedRows: 0 };
  const byDay = new Map<string, MeasurementValues>();
  for (const row of rows) {
    const dayKey = parseDayKey(row[columns.get('date')!] ?? '');
    if (!dayKey) {
      skipped.badDates++;
      continue;
    }
    const values = {} as MeasurementValues;
    for (const { field, names, max } of MEASUREMENT_COLUMNS) {
      values[field] = null;
      for (const [name, factor] of names) {
        const i = columns.get(name);
        const raw = i === undefined ? null : num(row[i]);
        // 0 means not measured.
        if (raw === null || raw === 0) continue;
        const value = round2(raw * factor);
        if (value > 0 && value <= max) values[field] = value;
        else skipped.invalidValues++;
        break;
      }
    }
    if (Object.values(values).every((v) => v === null)) {
      skipped.emptyRows++;
      continue;
    }
    const sameDay = byDay.get(dayKey);
    if (!sameDay) {
      byDay.set(dayKey, values);
      continue;
    }
    // The first row of the day in the file wins; later ones only add what it lacks.
    skipped.mergedRows++;
    for (const { field } of MEASUREMENT_COLUMNS) sameDay[field] ??= values[field];
  }
  const measurements = [...byDay].map(([dayKey, values]) => ({ dayKey, values }));
  measurements.sort((a, b) => (a.dayKey < b.dayKey ? -1 : 1));
  return ok({ measurements, skipped });
}
