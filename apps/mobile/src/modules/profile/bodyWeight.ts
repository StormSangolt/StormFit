export interface BodyWeightEntry {
  date: Date;
  weightKg: number;
}

export interface BodyWeightSummary {
  latest: number | null;
  changeKg: number | null;
  min: number | null;
  max: number | null;
  /** Measurements in the period, sorted by date (oldest first). */
  points: BodyWeightEntry[];
}

function endOfDayMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999).getTime();
}

function sortByDate(entries: readonly BodyWeightEntry[]): BodyWeightEntry[] {
  return [...entries].sort((a, b) => a.date.getTime() - b.date.getTime());
}

/**
 * Summarizes body weight measurements up to and including `today` (full calendar day).
 * Pure: does not mutate `entries`. With no measurements all numeric fields are null.
 */
export function summarizeBodyWeight(
  entries: readonly BodyWeightEntry[],
  today: Date,
): BodyWeightSummary {
  const cutoff = endOfDayMs(today);
  const points = sortByDate(entries.filter((entry) => entry.date.getTime() <= cutoff));

  if (points.length === 0) {
    return { latest: null, changeKg: null, min: null, max: null, points: [] };
  }

  const first = points[0]!;
  const last = points[points.length - 1]!;
  let min = first.weightKg;
  let max = first.weightKg;
  for (const point of points) {
    if (point.weightKg < min) min = point.weightKg;
    if (point.weightKg > max) max = point.weightKg;
  }

  return {
    latest: last.weightKg,
    changeKg: Math.round((last.weightKg - first.weightKg) * 100) / 100 || 0,
    min,
    max,
    points,
  };
}

/** Returns the weight of the last measurement on or before `date` (full calendar day), or null if there is none. */
export function weightOn(entries: readonly BodyWeightEntry[], date: Date): number | null {
  const target = endOfDayMs(date);
  let result: number | null = null;
  let resultTime = -Infinity;

  for (const entry of entries) {
    const time = entry.date.getTime();
    if (time <= target && time >= resultTime) {
      result = entry.weightKg;
      resultTime = time;
    }
  }
  return result;
}
