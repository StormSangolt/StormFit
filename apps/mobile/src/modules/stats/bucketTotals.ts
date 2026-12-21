/** Pure totals per day, week, month or quarter for a metric over a date range. */
import { addsVolume, isWorkingSet } from '@/lib/setRules';
import type { WorkoutView } from '@/modules/workout';

import { volumeContributionKg } from './comparison';
import type { ResolvedDateRange, TimeBucket } from './periods';

export type BucketMetric = 'volume' | 'sets' | 'duration' | 'workouts';

export const BUCKET_METRICS: readonly BucketMetric[] = ['volume', 'sets', 'duration', 'workouts'];

export interface BucketTotal {
  /** Stable bucket key, e.g. `2026-11-05`, `2026-W45`, `2026-11` or `2026-Q4`. */
  key: string;
  /** Short display label for the bucket. */
  label: string;
  /** kg for volume, count for sets/workouts, seconds for duration. */
  value: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isoWeekInfo(date: Date): { year: number; week: number } {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay() || 7; // Mon=1..Sun=7
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - (day - 1));
  const thursday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 3);
  const thursdayUtc = Date.UTC(thursday.getFullYear(), thursday.getMonth(), thursday.getDate());
  const yearStartUtc = Date.UTC(thursday.getFullYear(), 0, 1);
  const week = Math.floor((thursdayUtc - yearStartUtc) / (7 * 24 * 60 * 60 * 1000)) + 1;
  return { year: thursday.getFullYear(), week };
}

const dayFormatters = new Map<string, Intl.DateTimeFormat>();

/** One formatter per locale: day labels are built for every bucket and every workout. */
function dayFormatter(locale: string): Intl.DateTimeFormat {
  let formatter = dayFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric' });
    dayFormatters.set(locale, formatter);
  }
  return formatter;
}

function bucketKeyAndLabel(date: Date, bucket: TimeBucket, locale: string): { key: string; label: string } {
  if (bucket === 'day') {
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { key, label: dayFormatter(locale).format(date).replace(/\.$/, '') };
  }
  if (bucket === 'week') {
    const { year, week } = isoWeekInfo(date);
    const prefix = locale.startsWith('nb') || locale.startsWith('no') ? 'U' : 'W';
    return { key: `${year}-W${String(week).padStart(2, '0')}`, label: `${prefix}${week}` };
  }
  if (bucket === 'month') {
    const y = date.getFullYear();
    const m = date.getMonth();
    const short = new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(y, m, 1)).replace(/\.$/, '');
    const label = short.charAt(0).toUpperCase() + short.slice(1);
    return { key: `${y}-${String(m + 1).padStart(2, '0')}`, label };
  }
  const y = date.getFullYear();
  const q = Math.floor(date.getMonth() / 3) + 1;
  return { key: `${y}-Q${q}`, label: `Q${q} ${String(y).slice(-2)}` };
}

function bucketStart(date: Date, bucket: TimeBucket): Date {
  if (bucket === 'day') return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  if (bucket === 'week') {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const day = d.getDay() || 7; // Mon=1..Sun=7
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (day - 1));
  }
  if (bucket === 'month') {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }
  return new Date(date.getFullYear(), Math.floor(date.getMonth() / 3) * 3, 1);
}

function nextBucketStart(date: Date, bucket: TimeBucket): Date {
  if (bucket === 'day') return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
  if (bucket === 'week') return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 7);
  if (bucket === 'month') return new Date(date.getFullYear(), date.getMonth() + 1, 1);
  return new Date(date.getFullYear(), date.getMonth() + 3, 1);
}

function enumerateBuckets(range: ResolvedDateRange, locale: string): BucketTotal[] {
  if (range.from.getTime() > range.to.getTime()) return [];
  const totals: BucketTotal[] = [];
  const endMs = range.to.getTime();
  let cursor = bucketStart(range.from, range.bucket);

  while (cursor.getTime() <= endMs) {
    const { key, label } = bucketKeyAndLabel(cursor, range.bucket, locale);
    totals.push({ key, label, value: 0 });
    cursor = nextBucketStart(cursor, range.bucket);
  }
  return totals;
}

function workoutValue(workout: WorkoutView, metric: BucketMetric): number {
  if (metric === 'workouts') return 1;
  if (metric === 'duration') {
    const end = workout.endedAt ?? workout.startedAt;
    return Math.max(0, Math.round((end.getTime() - workout.startedAt.getTime()) / 1000));
  }

  let total = 0;
  for (const exercise of workout.exercises) {
    if (metric === 'volume' && !addsVolume(exercise.type)) continue;
    for (const set of exercise.sets) {
      if (!isWorkingSet(set)) continue;
      if (metric === 'sets') {
        total += 1;
      } else {
        const contribution = volumeContributionKg(set.weightKg, set.reps);
        if (contribution !== null) total += contribution;
      }
    }
  }
  return total;
}

/**
 * Pure: sums finished workouts per bucket (day/week/month/quarter from `range.bucket`) for the
 * requested metric. Empty buckets are kept with value 0, weeks start on Monday, and workouts
 * outside `range` are ignored. Volume excludes warmup and assisted sets.
 */
export function bucketTotals(
  workouts: readonly WorkoutView[],
  range: ResolvedDateRange,
  metric: BucketMetric,
  locale = 'nb',
): BucketTotal[] {
  const totals = enumerateBuckets(range, locale);
  const byKey = new Map(totals.map((total) => [total.key, total]));
  const fromMs = range.from.getTime();
  const toMs = range.to.getTime();

  for (const workout of workouts) {
    if (workout.endedAt === null) continue;
    const startedAtMs = workout.startedAt.getTime();
    if (startedAtMs < fromMs || startedAtMs > toMs) continue;
    const { key } = bucketKeyAndLabel(workout.startedAt, range.bucket, locale);
    const bucket = byKey.get(key);
    if (!bucket) continue;
    bucket.value += workoutValue(workout, metric);
  }

  if (metric === 'volume') {
    for (const total of totals) total.value = round2(total.value);
  }
  return totals;
}
