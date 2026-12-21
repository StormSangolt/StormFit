/** Pure trend series per day, week, month or quarter for a metric over a date range, with empty buckets filled. */
import { summarizeWorkout, type WorkoutView } from "@/modules/workout";

import type { ResolvedDateRange, TimeBucket } from "./periods";

export type TrendMetric = "volume" | "sets" | "duration" | "workouts";

export const TREND_METRICS: readonly TrendMetric[] = [
  "volume",
  "sets",
  "duration",
  "workouts",
];

export interface TrendPoint {
  key: string;
  label: string;
  /** Canonical value: kg for volume, count for sets/workouts, minutes for duration. */
  value: number;
}

export interface TrendSeries {
  metric: TrendMetric;
  bucket: TimeBucket;
  points: TrendPoint[];
  average: number;
  /** Percentage change from second-to-last to last bucket, or null when not comparable. */
  deltaPct: number | null;
}

function isoWeekInfo(date: Date): { year: number; week: number; monday: Date } {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay() || 7; // Mon=1..Sun=7
  const monday = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() - (day - 1),
  );
  const thursday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 3,
  );
  const yearStart = new Date(thursday.getFullYear(), 0, 1);
  const week = Math.ceil(
    ((thursday.getTime() - yearStart.getTime()) / (24 * 60 * 60 * 1000) + 1) /
      7,
  );
  return { year: thursday.getFullYear(), week, monday };
}

function bucketKeyAndLabel(
  date: Date,
  bucket: TimeBucket,
  locale: string,
): { key: string; label: string } {
  if (bucket === "day") {
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const label = new Intl.DateTimeFormat(locale, {
      day: "numeric",
      month: "numeric",
    })
      .format(date)
      .replace(/\.$/, "");
    return { key, label };
  }
  if (bucket === "week") {
    const { year, week } = isoWeekInfo(date);
    const prefix =
      locale.startsWith("nb") || locale.startsWith("no") ? "U" : "W";
    return {
      key: `${year}-W${String(week).padStart(2, "0")}`,
      label: `${prefix}${week}`,
    };
  }
  if (bucket === "month") {
    const y = date.getFullYear();
    const m = date.getMonth();
    const short = new Intl.DateTimeFormat(locale, { month: "short" })
      .format(new Date(y, m, 1))
      .replace(/\.$/, "");
    const label = short.charAt(0).toUpperCase() + short.slice(1);
    return { key: `${y}-${String(m + 1).padStart(2, "0")}`, label };
  }
  const y = date.getFullYear();
  const q = Math.floor(date.getMonth() / 3) + 1;
  return { key: `${y}-Q${q}`, label: `Q${q} ${String(y).slice(-2)}` };
}

function enumerateBuckets(
  range: ResolvedDateRange,
  locale: string,
): TrendPoint[] {
  const points: TrendPoint[] = [];
  const seen = new Set<string>();
  const cursor = new Date(
    range.from.getFullYear(),
    range.from.getMonth(),
    range.from.getDate(),
  );
  const endMs = range.to.getTime();

  while (cursor.getTime() <= endMs) {
    const { key, label } = bucketKeyAndLabel(cursor, range.bucket, locale);
    if (!seen.has(key)) {
      seen.add(key);
      points.push({ key, label, value: 0 });
    }
    if (range.bucket === "day") cursor.setDate(cursor.getDate() + 1);
    else if (range.bucket === "week") cursor.setDate(cursor.getDate() + 7);
    else if (range.bucket === "month")
      cursor.setMonth(cursor.getMonth() + 1, 1);
    else cursor.setMonth(cursor.getMonth() + 3, 1);
  }

  // Ensure the end date's bucket is always included even when stepping overshoots.
  const last = bucketKeyAndLabel(range.to, range.bucket, locale);
  if (!seen.has(last.key)) {
    points.push({ key: last.key, label: last.label, value: 0 });
  }
  return points;
}

/**
 * Aggregates finished workouts in `range` into a time-bucketed trend series for
 * volume (canonical kg), working sets, duration (minutes), or workout count.
 */
export function buildTrendSeries(
  workouts: readonly WorkoutView[],
  range: ResolvedDateRange,
  metric: TrendMetric,
  locale = "nb",
): TrendSeries {
  const points = enumerateBuckets(range, locale);
  const byKey = new Map(points.map((p) => [p.key, p]));
  const fromMs = range.from.getTime();
  const toMs = range.to.getTime();

  for (const w of workouts) {
    const t = w.startedAt.getTime();
    if (t < fromMs || t > toMs) continue;
    const { key } = bucketKeyAndLabel(w.startedAt, range.bucket, locale);
    const point = byKey.get(key);
    if (!point) continue;

    const summary = summarizeWorkout(w, w.endedAt ?? w.startedAt);
    switch (metric) {
      case "volume":
        point.value = Math.round((point.value + summary.volumeKg) * 10) / 10;
        break;
      case "sets":
        point.value += summary.workingSets;
        break;
      case "duration":
        point.value += Math.round(summary.durationS / 60);
        break;
      case "workouts":
        point.value += 1;
        break;
    }
  }

  const total = points.reduce((sum, p) => sum + p.value, 0);
  const average =
    points.length > 0 ? Math.round((total / points.length) * 10) / 10 : 0;

  let deltaPct: number | null = null;
  if (points.length >= 2) {
    const prev = points[points.length - 2]!.value;
    const curr = points[points.length - 1]!.value;
    if (prev > 0) deltaPct = Math.round(((curr - prev) / prev) * 100);
  }

  return { metric, bucket: range.bucket, points, average, deltaPct };
}
