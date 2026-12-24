/** Supported weight display/input units. All stored database weights remain canonical kg. */
export type WeightUnit = 'kg' | 'lbs';

export const WEIGHT_UNITS: readonly WeightUnit[] = ['kg', 'lbs'];

/** Exact international avoirdupois pound conversion factor (1 kg in lbs). */
export const KG_TO_LBS = 2.20462262185;

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * A set's weight as Postgres stores it (`numeric(6, 2)`), so a synced and an unsynced set with the same
 * weight are equal (#256). The inner rounding removes float noise: 20.415 × 100 is 2041.4999….
 */
export function roundWeightKg(kg: number): number {
  return Math.round(roundTo(kg * 100, 4)) / 100;
}

/** The same set with its weight rounded by `roundWeightKg`. */
export function withRoundedWeight<T extends { weightKg: number | null }>(set: T): T {
  return set.weightKg === null ? set : { ...set, weightKg: roundWeightKg(set.weightKg) };
}

/**
 * Converts a canonical kg weight to the user's display unit.
 * In lbs, rounds cleanly to 1 decimal place (e.g. 100 kg -> 220.5 lbs) while keeping kg untouched.
 */
export function kgToDisplayWeight(kg: number, unit: WeightUnit): number {
  if (unit === 'kg') return kg;
  return roundTo(kg * KG_TO_LBS, 1);
}

/**
 * Converts a user-entered weight in the active display unit back into canonical kg for SQLite/Postgres.
 * Rounds to 2 decimals (`roundWeightKg`); shown in lbs again, that is still the number the user typed.
 */
export function displayWeightToKg(value: number, unit: WeightUnit): number {
  return roundWeightKg(unit === 'kg' ? value : value / KG_TO_LBS);
}

/** Converts a total volume in canonical kg to the active display unit (rounded to 1 decimal). */
export function kgToDisplayVolume(volumeKg: number, unit: WeightUnit): number {
  if (unit === 'kg') return roundTo(volumeKg, 1);
  return roundTo(volumeKg * KG_TO_LBS, 1);
}

/** Formats a canonical volume in kg with locale-aware grouping and the active unit suffix. */
export function formatVolume(volumeKg: number, unit: WeightUnit, locale: string): string {
  const value = kgToDisplayVolume(volumeKg, unit);
  const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  return `${formatted} ${unit}`;
}
