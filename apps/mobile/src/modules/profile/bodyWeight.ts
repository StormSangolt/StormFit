/** Pure body weight rules: the period summary, the 7-day average trend and the change per week (#212). */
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

export interface BodyWeightTrendPoint extends BodyWeightEntry {
  /** Average of the days measured in the 7 calendar days ending on this day. */
  trendKg: number;
}

export interface BodyWeightTrend {
  /** Measurements up to today with their trend value, oldest first. */
  points: BodyWeightTrendPoint[];
  /** The trend value at the newest measurement, or null without measurements. */
  latestTrendKg: number | null;
  /** Change per week over the last 4 weeks, or null when those have measurements less than a week apart. */
  weeklyChangeKg: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const TREND_DAYS = 7;
const WEEKLY_CHANGE_DAYS = 28;

/** Number of the local calendar day; days next to each other differ by 1, also across a clock change. */
function dayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Slope (kg per day) of the straight line that fits the days best, so gaps and single odd days weigh little. */
function slopePerDay(days: readonly { day: number; kg: number }[]): number {
  const meanDay = mean(days.map((d) => d.day));
  const meanKg = mean(days.map((d) => d.kg));
  let covariance = 0;
  let variance = 0;
  for (const { day, kg } of days) {
    covariance += (day - meanDay) * (kg - meanKg);
    variance += (day - meanDay) ** 2;
  }
  return covariance / variance;
}

/**
 * Smooths body weight up to and including `today`: a 7-day average per measurement and the change per week.
 * Days without a measurement are left out, never filled in, and a day measured twice counts once with its average.
 * Pure: does not mutate `entries`.
 */
export function bodyWeightTrend(entries: readonly BodyWeightEntry[], today: Date): BodyWeightTrend {
  const { points } = summarizeBodyWeight(entries, today);

  const weightsByDay = new Map<number, number[]>();
  for (const point of points) {
    const day = dayNumber(point.date);
    const weights = weightsByDay.get(day);
    if (weights) weights.push(point.weightKg);
    else weightsByDay.set(day, [point.weightKg]);
  }
  const kgByDay = new Map([...weightsByDay].map(([day, weights]) => [day, mean(weights)]));

  const trendPoints = points.map((point) => {
    const day = dayNumber(point.date);
    const window: number[] = [];
    for (let d = day - TREND_DAYS + 1; d <= day; d++) {
      const kg = kgByDay.get(d);
      if (kg !== undefined) window.push(kg);
    }
    return { ...point, trendKg: mean(window) };
  });

  const firstDay = dayNumber(today) - WEEKLY_CHANGE_DAYS + 1;
  const recent = [...kgByDay].filter(([day]) => day >= firstDay).map(([day, kg]) => ({ day, kg }));
  const spanDays = recent.length > 0 ? recent[recent.length - 1]!.day - recent[0]!.day : 0;

  return {
    points: trendPoints,
    latestTrendKg: trendPoints[trendPoints.length - 1]?.trendKg ?? null,
    weeklyChangeKg: spanDays >= 7 ? slopePerDay(recent) * 7 : null,
  };
}
