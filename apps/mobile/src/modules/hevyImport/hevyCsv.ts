/**
 * Reads Hevy's workout export (Settings → Export & import data → Export workouts):
 * one row per set, with the workout's title and times repeated on every row.
 * Columns: title, start_time, end_time, description, exercise_title,
 * superset_id, exercise_notes, set_index, set_type, weight_kg (or weight_lbs),
 * reps, distance_km (or distance_miles), duration_seconds, rpe.
 * Times are the phone's local time without a zone, e.g. «26 Jan 2024, 09:13».
 * StormFit's own export (exportCsv.ts) adds start_utc_offset and end_utc_offset.
 */
import type { SetKind } from '@/db/schema';
import { fail, ok, type Result } from '@/lib/result';
import { roundWeightKg } from '@/lib/weight';
import { SET_FIELD_MAX, WORKOUT_TITLE_MAX } from '@/modules/workout';

import { parseCsv } from './csv';
import { HEVY_IMPORT_ERRORS } from './errors';
import type { HevyExercise, HevyFile, HevySet, HevyWorkout, SkipNote } from './types';

const REQUIRED = ['title', 'start_time', 'exercise_title', 'reps'] as const;
export const LB_IN_KG = 0.45359237;
const MILE_IN_M = 1609.344;

// English as Hevy writes it, plus Norwegian in case the export follows the phone's language.
const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, mai: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, okt: 9, nov: 10, dec: 11, des: 11,
};

const pad = (n: number) => String(n).padStart(2, '0');

/** A time read from the file: the instant, and the wall-clock text it says. */
interface SourceTime {
  date: Date;
  /** E.g. «2026-12-01T17:30»: the same whatever the phone's time zone or Hevy's language. */
  wallClock: string;
}

/** Minutes east of UTC for «+01:00», or null if missing or unreadable. */
function parseOffset(value: string | undefined): number | null {
  const match = /^([+-])(\d{2}):?(\d{2})$/.exec((value ?? '').trim());
  if (!match) return null;
  return (match[1] === '-' ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
}

/**
 * Builds a time from a wall clock and rejects ones that do not exist (e.g. 31
 * Feb). The wall clock is read at `offset` when the file gives one, otherwise
 * in the phone's time zone.
 */
function localTime(offset: number | null, y: number, m: number, d: number, h: number, min: number, s = 0): SourceTime | null {
  if (h > 23 || min > 59 || s > 59) return null;
  let date: Date;
  if (offset === null) {
    date = new Date(y, m, d, h, min, s);
    if (date.getFullYear() !== y || date.getMonth() !== m || date.getDate() !== d) return null;
  } else {
    // Checked in UTC: the time may fall in a DST gap of this phone's zone.
    const utc = new Date(Date.UTC(y, m, d, h, min, s));
    if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m || utc.getUTCDate() !== d) return null;
    date = new Date(utc.getTime() - offset * 60_000);
  }
  return { date, wallClock: `${y}-${pad(m + 1)}-${pad(d)}T${pad(h)}:${pad(min)}${s ? `:${pad(s)}` : ''}` };
}

export function parseSourceTime(value: string, utcOffset?: string): SourceTime | null {
  const offset = parseOffset(utcOffset);
  const text = value.trim();
  const hevy = /^(\d{1,2})\.? ([A-Za-zæøåÆØÅ]+)\.? (\d{4}),? (\d{1,2})[:.](\d{2})$/.exec(text);
  if (hevy) {
    const month = MONTHS[hevy[2]!.slice(0, 3).toLowerCase()];
    if (month === undefined) return null;
    return localTime(offset, Number(hevy[3]), month, Number(hevy[1]), Number(hevy[4]), Number(hevy[5]));
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(text);
  if (iso) {
    if (iso[8]) {
      // A time with a zone is one instant: its key is that instant in UTC.
      const ms = Date.parse(text.replace(' ', 'T'));
      return Number.isNaN(ms) ? null : { date: new Date(ms), wallClock: new Date(ms).toISOString() };
    }
    return localTime(offset, Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]), Number(iso[4]), Number(iso[5]), Number(iso[6] ?? 0));
  }
  return null;
}

/** Parses Hevy's «26 Jan 2024, 09:13» (local time), or an ISO date. Null if unreadable. */
export function parseHevyDate(value: string, utcOffset?: string): Date | null {
  return parseSourceTime(value, utcOffset)?.date ?? null;
}

export function num(value: string | undefined): number | null {
  if (value === undefined) return null;
  const text = value.trim().replace(',', '.');
  if (text === '') return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

const round = (n: number, decimals: number) => Math.round(n * 10 ** decimals) / 10 ** decimals;

function setKind(value: string | undefined): SetKind {
  switch ((value ?? '').trim().toLowerCase()) {
    case 'warmup':
      return 'warmup';
    case 'dropset':
    case 'drop':
      return 'drop';
    case 'failure':
      return 'failure';
    default:
      // normal and anything unknown count as a normal set.
      return 'normal';
  }
}

/** Whether the server accepts every value of the set: none negative or above its column's limit. */
const isSyncable = (set: HevySet) =>
  (Object.keys(SET_FIELD_MAX) as (keyof typeof SET_FIELD_MAX)[]).every((field) => {
    const value = set[field];
    return value === null || (value >= 0 && value <= SET_FIELD_MAX[field]);
  });

const textOrNull = (value: string | undefined) => {
  const text = (value ?? '').trim();
  return text === '' ? null : text;
};

/**
 * Parses the CSV text of a Hevy export into workouts. Rows that cannot be
 * used are listed in `skipped`. Fails only when the file is not a Hevy export.
 */
export function parseHevyCsv(text: string): Result<HevyFile> {
  const [header, ...rows] = parseCsv(text);
  if (!header) return fail(HEVY_IMPORT_ERRORS.notHevyCsv);
  const columns = new Map(header.map((name, i) => [name.trim().toLowerCase(), i]));
  if (REQUIRED.some((name) => !columns.has(name))) return fail(HEVY_IMPORT_ERRORS.notHevyCsv);
  const col = (row: string[], name: string) => {
    const i = columns.get(name);
    return i === undefined ? undefined : row[i];
  };

  const workouts: HevyWorkout[] = [];
  const skipped: SkipNote[] = [];
  const badDates = new Set<string>();
  let emptySets = 0;
  let current = null as { key: string; workout: HevyWorkout; exercise: HevyExercise | null; lastIndex: number } | null;

  for (const row of rows) {
    const title = (col(row, 'title') ?? '').trim();
    const start = col(row, 'start_time') ?? '';
    const end = col(row, 'end_time') ?? '';
    const startOffset = col(row, 'start_utc_offset');
    const endOffset = col(row, 'end_utc_offset');
    const key = [title, start, end, startOffset, endOffset].join('\u0000');

    if (current?.key !== key) {
      const startTime = parseSourceTime(start, startOffset);
      if (!startTime) {
        current = null;
        if (!badDates.has(key)) {
          badDates.add(key);
          skipped.push({ kind: 'badDate', title, value: start });
        }
        continue;
      }
      const startedAt = startTime.date;
      const endedAt = parseHevyDate(end, endOffset);
      const characters = Array.from(title);
      const workout: HevyWorkout = {
        title: characters.slice(0, WORKOUT_TITLE_MAX).join(''),
        titleShortened: characters.length > WORKOUT_TITLE_MAX,
        invalidSets: 0,
        sourceStart: startTime.wallClock,
        startedAt,
        endedAt: endedAt && endedAt >= startedAt ? endedAt : startedAt,
        description: textOrNull(col(row, 'description')),
        exercises: [],
      };
      workouts.push(workout);
      current = { key, workout, exercise: null, lastIndex: -1 };
    }

    const exerciseTitle = (col(row, 'exercise_title') ?? '').trim();
    const index = num(col(row, 'set_index')) ?? current.lastIndex + 1;
    // A new block starts when the exercise changes, or the same exercise starts over at set 0.
    if (!current.exercise || current.exercise.title !== exerciseTitle || index <= current.lastIndex) {
      current.exercise = { title: exerciseTitle, notes: textOrNull(col(row, 'exercise_notes')), sets: [] };
      current.workout.exercises.push(current.exercise);
    }
    current.lastIndex = index;

    const kg = num(col(row, 'weight_kg'));
    const lbs = num(col(row, 'weight_lbs'));
    const km = num(col(row, 'distance_km'));
    const miles = num(col(row, 'distance_miles'));
    const reps = num(col(row, 'reps'));
    const duration = num(col(row, 'duration_seconds'));
    const set: HevySet = {
      kind: setKind(col(row, 'set_type')),
      weightKg: kg !== null ? roundWeightKg(kg) : lbs !== null ? roundWeightKg(lbs * LB_IN_KG) : null,
      reps: reps === null ? null : Math.round(reps),
      durationS: duration === null ? null : Math.round(duration),
      distanceM: km !== null ? round(km * 1000, 1) : miles !== null ? round(miles * MILE_IN_M, 1) : null,
    };
    if (set.weightKg === null && set.reps === null && set.durationS === null && set.distanceM === null) {
      emptySets++;
      continue;
    }
    if (!isSyncable(set)) {
      current.workout.invalidSets++;
      continue;
    }
    current.exercise.sets.push(set);
  }

  for (const w of workouts) w.exercises = w.exercises.filter((e) => e.sets.length > 0);
  if (emptySets > 0) skipped.push({ kind: 'emptySets', count: emptySets });
  return ok({ workouts, skipped });
}
