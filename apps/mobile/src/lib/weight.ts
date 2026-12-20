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
 * Converts a canonical kg weight to the user's display unit.
 * In lbs, rounds cleanly to 1 decimal place (e.g. 100 kg -> 220.5 lbs) while keeping kg untouched.
 */
export function kgToDisplayWeight(kg: number, unit: WeightUnit): number {
  if (unit === 'kg') return kg;
  return roundTo(kg * KG_TO_LBS, 1);
}

/**
 * Converts a user-entered weight in the active display unit back into canonical kg for SQLite/Postgres.
 * Rounds converted lbs values to 3 decimals so round-trip display stays accurate without float noise.
 */
export function displayWeightToKg(value: number, unit: WeightUnit): number {
  if (unit === 'kg') return value;
  return roundTo(value / KG_TO_LBS, 3);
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
