/** Pure set-field rules per exercise type: which fields show, which are required, parsing and formatting. */
import type { ExerciseType } from '@/db/schema';
import { displayWeightToKg, kgToDisplayWeight, type WeightUnit } from '@/lib/weight';

import type { SetValues, WorkoutExerciseView, WorkoutSet } from './storage';

/**
 * Which inputs a set shows for an exercise type, in display order.
 * Floors and steps (Hevy's floors_duration / steps_duration) are stored in `reps`.
 */
export type SetField = 'weight' | 'reps' | 'duration' | 'distanceKm' | 'distanceM' | 'floors' | 'steps';

const FIELDS: Record<ExerciseType, SetField[]> = {
  weight_reps: ['weight', 'reps'],
  reps_only: ['reps'],
  bodyweight_weighted: ['weight', 'reps'],
  bodyweight_assisted: ['weight', 'reps'],
  duration: ['duration'],
  distance_duration: ['distanceKm', 'duration'],
  short_distance_weight: ['weight', 'distanceM'],
  floors_duration: ['floors', 'duration'],
  steps_duration: ['steps', 'duration'],
};

export function setFieldsFor(type: ExerciseType): SetField[] {
  return FIELDS[type];
}

/** Fields that may stay empty when a set is ticked: extra or assisting weight on bodyweight exercises. */
const OPTIONAL: Partial<Record<ExerciseType, SetField[]>> = {
  bodyweight_weighted: ['weight'],
  bodyweight_assisted: ['weight'],
};

export function requiredFieldsFor(type: ExerciseType): SetField[] {
  const optional = OPTIONAL[type] ?? [];
  return FIELDS[type].filter((f) => !optional.includes(f));
}

/** "100,5" or "100.5" → 100.5. Empty → null. Garbage or negative → undefined (reject). */
export function parseDecimal(text: string): number | null | undefined {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  if (!/^\d+(\.\d+)?$/.test(t) && !/^\d+\.$/.test(t)) return undefined;
  return Number(t);
}

/** "90", "1:30" or "1:02:03" → seconds. Empty → null. Garbage → undefined. */
export function parseDuration(text: string): number | null | undefined {
  const t = text.trim();
  if (t === '') return null;
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return undefined;
  return t.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return '';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Shows a number without trailing zeros, with the locale's decimal separator. */
export function formatDecimal(value: number | null, decimalSeparator: string): string {
  if (value === null) return '';
  return String(Number(value.toFixed(3))).replace('.', decimalSeparator);
}

const VALUE_KEY: Record<SetField, keyof SetValues> = {
  weight: 'weightKg',
  reps: 'reps',
  floors: 'reps',
  steps: 'reps',
  duration: 'durationS',
  distanceKm: 'distanceM',
  distanceM: 'distanceM',
};

/** Whether a set has every value its exercise type requires, so it may stay ticked. */
export function hasRequiredValues(type: ExerciseType, values: SetValues): boolean {
  return requiredFieldsFor(type).every((f) => values[VALUE_KEY[f]] !== null);
}

/**
 * Strips disallowed characters as the user types, so letters like "h" never
 * enter numeric or duration inputs even when Android shows a full keyboard.
 */
export function sanitizeFieldInput(field: SetField, text: string): string {
  switch (field) {
    case 'reps':
    case 'floors':
    case 'steps':
      return text.replace(/[^0-9]/g, '');
    case 'weight':
    case 'distanceKm':
    case 'distanceM': {
      const cleaned = text.replace(/[^0-9.,]/g, '');
      let seenSep = false;
      let out = '';
      for (const ch of cleaned) {
        if (ch === '.' || ch === ',') {
          if (seenSep) continue;
          seenSep = true;
        }
        out += ch;
      }
      return out;
    }
    case 'duration': {
      const cleaned = text.replace(/[^0-9:]/g, '');
      let colons = 0;
      let out = '';
      for (const ch of cleaned) {
        if (ch === ':') {
          if (colons >= 2) continue;
          colons += 1;
        }
        out += ch;
      }
      return out;
    }
  }
}

/** The first set after `setId` in the same exercise that is not done, or null when there is none (#300). */
export function nextOpenSet(exercises: readonly WorkoutExerciseView[], setId: string): WorkoutSet | null {
  const sets = exercises.find((exercise) => exercise.sets.some((s) => s.id === setId))?.sets ?? [];
  return sets.slice(sets.findIndex((s) => s.id === setId) + 1).find((s) => s.completedAt === null) ?? null;
}

/**
 * Upper bounds matching Postgres `workouts.sets` column definitions
 * (`supabase/migrations/20261209000200_workouts_schema.sql`), so locally
 * accepted values never fail to sync.
 */
export const SET_FIELD_MAX: Record<keyof SetValues, number> = {
  /** `weight_kg numeric(6, 2)` */
  weightKg: 9999.99,
  /** `reps integer` (signed 32-bit int, also used for floors and steps) */
  reps: 2_147_483_647,
  /** `duration_s integer` (signed 32-bit int) */
  durationS: 2_147_483_647,
  /** `distance_m numeric(9, 2)` */
  distanceM: 9_999_999.99,
};

/** Soft confirmation threshold in canonical kg (#207); values above this ask before saving. */
export const SOFT_MAX_WEIGHT_KG = 500;

/** Returns true when a weight exceeds the soft sanity threshold (500 kg). */
export function isUnusuallyHeavyWeight(weightKg: number | null | undefined): boolean {
  return typeof weightKg === 'number' && Number.isFinite(weightKg) && weightKg > SOFT_MAX_WEIGHT_KG;
}

function withinMax(value: number | null | undefined, max: number): number | null | undefined {
  if (value === undefined || value === null) return value;
  return Number.isFinite(value) && value <= max ? value : undefined;
}

/** Reads one field's text into the matching stored values. `undefined` means the text is invalid. */
export function parseField(field: SetField, text: string, weightUnit: WeightUnit = 'kg'): Partial<SetValues> | undefined {
  switch (field) {
    case 'weight': {
      const v = parseDecimal(text);
      if (v === undefined) return undefined;
      const kg = v === null ? null : withinMax(displayWeightToKg(v, weightUnit), SET_FIELD_MAX.weightKg);
      return kg === undefined ? undefined : { weightKg: kg };
    }
    case 'reps':
    case 'floors':
    case 'steps': {
      const v = withinMax(parseDecimal(text), SET_FIELD_MAX.reps);
      return v === undefined || (v !== null && !Number.isInteger(v)) ? undefined : { reps: v };
    }
    case 'duration': {
      const v = withinMax(parseDuration(text), SET_FIELD_MAX.durationS);
      return v === undefined ? undefined : { durationS: v };
    }
    case 'distanceKm': {
      const v = parseDecimal(text);
      if (v === undefined) return undefined;
      if (v === null) return { distanceM: null };
      const meters = withinMax(Math.round(v * 1000 * 100) / 100, SET_FIELD_MAX.distanceM);
      return meters === undefined ? undefined : { distanceM: meters };
    }
    case 'distanceM': {
      const v = withinMax(parseDecimal(text), SET_FIELD_MAX.distanceM);
      return v === undefined ? undefined : { distanceM: v };
    }
  }
}

/** Formats a field's stored value for its input. */
export function formatField(
  field: SetField,
  values: SetValues,
  decimalSeparator: string,
  weightUnit: WeightUnit = 'kg',
): string {
  switch (field) {
    case 'weight':
      return formatDecimal(
        values.weightKg === null ? null : kgToDisplayWeight(values.weightKg, weightUnit),
        decimalSeparator,
      );
    case 'reps':
    case 'floors':
    case 'steps':
      return values.reps === null ? '' : String(values.reps);
    case 'duration':
      return formatDuration(values.durationS);
    case 'distanceKm':
      return formatDecimal(values.distanceM === null ? null : values.distanceM / 1000, decimalSeparator);
    case 'distanceM':
      return formatDecimal(values.distanceM, decimalSeparator);
  }
}

/**
 * A previous set in one short line for the «Forrige» column, e.g. «100 kg × 5».
 * Empty fields are left out; an empty set gives ''.
 */
export function formatPreviousSet(
  fields: SetField[],
  values: SetValues,
  decimalSeparator: string,
  units = true,
  weightUnit: WeightUnit = 'kg',
  /** The weight is help from a machine or band: shown with a minus (#61). */
  assisted = false,
): string {
  const unitLabels: Partial<Record<SetField, string>> = { weight: weightUnit, distanceKm: 'km', distanceM: 'm' };
  return fields
    .map((f) => {
      const text = formatField(f, values, decimalSeparator, weightUnit);
      if (text === '') return '';
      const unit = units ? unitLabels[f] : undefined;
      const sign = assisted && units && f === 'weight' && values.weightKg ? '−' : '';
      return unit ? `${sign}${text} ${unit}` : text;
    })
    .filter((part) => part !== '')
    .join(units ? ' × ' : '×');
}

/**
 * Last time's values shown faintly inside the inputs. Ticking a set with an
 * empty field uses that value, so repeating last time is one tap.
 */
export function fillFromPrevious(drafts: readonly string[], previous: readonly string[]): string[] {
  return drafts.map((d, i) => (d.trim() === '' && previous[i] ? previous[i] : d));
}

/**
 * Copies every available value from the previous set into the row's inputs
 * (overwriting both empty and already-filled fields) without ticking the set (#88).
 * Returns null when there are no previous values to copy.
 */
export function copyFromPrevious(drafts: readonly string[], previous: readonly string[]): string[] | null {
  if (previous.every((p) => p.trim() === '')) return null;
  return drafts.map((d, i) => {
    const prev = previous[i];
    return prev && prev.trim() !== '' ? prev : d;
  });
}

export type SetCommit =
  | { kind: 'save'; values: Partial<SetValues>; completed?: boolean }
  | { kind: 'invalid'; invalidFields: SetField[] }
  | { kind: 'missing'; missingFields: SetField[] };

/**
 * Decides what to save from a set's input texts. Any invalid field blocks the
 * whole commit, ticking included: the set is never completed with stale values.
 * Ticking also needs every required field filled in; unticking never does.
 */
export function planSetCommit(
  fields: SetField[],
  texts: string[],
  completed?: boolean,
  required: SetField[] = fields,
  weightUnit: WeightUnit = 'kg',
): SetCommit {
  let values: Partial<SetValues> = {};
  const invalidFields: SetField[] = [];
  fields.forEach((field, i) => {
    const parsed = parseField(field, texts[i] ?? '', weightUnit);
    if (parsed === undefined) invalidFields.push(field);
    else values = { ...values, ...parsed };
  });
  if (invalidFields.length > 0) return { kind: 'invalid', invalidFields };
  if (completed === true) {
    const missingFields = fields.filter((f, i) => required.includes(f) && (texts[i] ?? '').trim() === '');
    if (missingFields.length > 0) return { kind: 'missing', missingFields };
  }
  return completed === undefined ? { kind: 'save', values } : { kind: 'save', values, completed };
}
