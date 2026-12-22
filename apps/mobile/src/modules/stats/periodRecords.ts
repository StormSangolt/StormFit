/** Pure personal records within a period (week, month, year or all time). */
import { isAssisted, isWorkingSet, loadKg } from '@/lib/setRules';
import type { WorkoutView } from '@/modules/workout';

import { estimateOneRepMax } from './exerciseStats';

export type RecordPeriod = 'week' | 'month' | 'year' | 'all';

export interface MostRepsAtWeight {
  weightKg: number;
  reps: number;
}

export interface PeriodRecords {
  topWeightKg: number | null;
  mostRepsAtWeight: MostRepsAtWeight | null;
  bestE1rmKg: number | null;
  bestSessionVolumeKg: number | null;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

function periodRange(period: RecordPeriod, today: Date): { from: Date | null; to: Date | null } {
  const to = endOfDay(today);
  if (period === 'all') return { from: null, to };
  if (period === 'week') {
    const mondayOffset = (today.getDay() + 6) % 7;
    const from = startOfDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset));
    return { from, to };
  }
  if (period === 'month') {
    return { from: new Date(today.getFullYear(), today.getMonth(), 1), to };
  }
  return { from: new Date(today.getFullYear(), 0, 1), to };
}

/**
 * Pure: computes personal records for one exercise in a period from finished workouts.
 * Assisted and unticked sets never count; warmups count for all but session volume (#145). With no qualifying sets every field is null.
 * Weeks start on Monday, and periods end at the end of `today`.
 */
export function recordsForPeriod(
  workouts: readonly WorkoutView[],
  exerciseId: string,
  period: RecordPeriod,
  today: Date,
): PeriodRecords {
  const { from, to } = periodRange(period, today);
  const fromMs = from?.getTime() ?? null;
  const toMs = to?.getTime() ?? null;

  let topWeightKg: number | null = null;
  let mostRepsAtWeight: MostRepsAtWeight | null = null;
  let bestE1rmKg: number | null = null;
  let bestSessionVolumeKg: number | null = null;

  for (const workout of workouts) {
    if (workout.endedAt === null) continue;
    const startedMs = workout.startedAt.getTime();
    if (fromMs !== null && startedMs < fromMs) continue;
    if (toMs !== null && startedMs > toMs) continue;

    let sessionVolume = 0;

    for (const exercise of workout.exercises) {
      if (exercise.exerciseId !== exerciseId) continue;
      if (isAssisted(exercise.type)) continue;

      for (const set of exercise.sets) {
        if (set.completedAt === null) continue;
        const weightKg = set.weightKg !== null && Number.isFinite(set.weightKg) && set.weightKg > 0 ? set.weightKg : null;

        if (weightKg !== null && (topWeightKg === null || weightKg > topWeightKg)) topWeightKg = weightKg;

        const reps = set.reps !== null && Number.isInteger(set.reps) && set.reps > 0 ? set.reps : null;
        if (reps === null) continue;

        if (
          weightKg !== null &&
          (mostRepsAtWeight === null ||
            reps > mostRepsAtWeight.reps ||
            (reps === mostRepsAtWeight.reps && weightKg > mostRepsAtWeight.weightKg))
        ) {
          mostRepsAtWeight = { weightKg, reps };
        }

        // Volume and 1RM count body weight on bodyweight exercises (#59).
        const load = loadKg(exercise.type, weightKg, workout.bodyWeightKg);
        if (load === null) continue;
        if (isWorkingSet(set)) sessionVolume += load * reps;

        const e1rm = estimateOneRepMax(load, reps);
        if (e1rm !== null && (bestE1rmKg === null || e1rm > bestE1rmKg)) bestE1rmKg = e1rm;
      }
    }

    if (sessionVolume > 0) {
      const rounded = round2(sessionVolume);
      if (bestSessionVolumeKg === null || rounded > bestSessionVolumeKg) bestSessionVolumeKg = rounded;
    }
  }

  return { topWeightKg, mostRepsAtWeight, bestE1rmKg, bestSessionVolumeKg };
}
