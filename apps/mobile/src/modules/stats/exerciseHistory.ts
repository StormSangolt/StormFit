/** Pure: one exercise's past sessions as list rows with their sets, marking sets that were a record. */
import type { ExerciseType } from '@/db/schema';
import type { WorkoutView } from '@/modules/workout';

import { canHavePersonalRecord } from './prMarks';
import { detectSetPersonalRecords, emptyPrBaseline, type ExercisePrBaseline } from './records';

export interface ExerciseHistorySet {
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
  /** True when the set was a personal record when it was done (rules in records.ts). */
  isPr: boolean;
}

export interface ExerciseHistoryRow {
  workoutId: string;
  /** When the workout started. */
  date: Date;
  /** Decides which values a set shows (#257). */
  type: ExerciseType;
  /** Completed sets of the exercise in set order; a warmup only when it was a record (#145). */
  sets: ExerciseHistorySet[];
}

/**
 * Pure: previous workouts that contain `exerciseId`, newest first. Each row has the workout's
 * date and its completed, non-warmup sets (unticked sets are dropped, and warmups unless they
 * were a record, #145). Workouts without any set left for the exercise are left out.
 *
 * Sets are marked `isPr` in one pass from oldest to newest against a running baseline that starts
 * at `priorBaseline` (the exercise's records before the oldest workout passed in; empty by default,
 * so the first session gives no PR marks).
 */
export function exerciseHistory(
  workouts: readonly WorkoutView[],
  exerciseId: string,
  priorBaseline: ExercisePrBaseline = emptyPrBaseline(exerciseId),
): ExerciseHistoryRow[] {
  const rows: ExerciseHistoryRow[] = [];
  const oldestFirst = workouts
    .filter((workout) => workout.endedAt !== null)
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  let baseline = priorBaseline;

  for (const workout of oldestFirst) {
    let state = baseline;
    const sets: ExerciseHistorySet[] = [];
    let type: ExerciseType | undefined;
    for (const exercise of workout.exercises) {
      if (exercise.exerciseId !== exerciseId) continue;
      type = exercise.type;
      const canPr = canHavePersonalRecord(exercise.type);
      for (const set of exercise.sets) {
        const check = detectSetPersonalRecords(set, state, exercise.type, workout.bodyWeightKg);
        state = check.nextBaseline ?? state;
        const isPr = canPr && check.kinds.length > 0;
        if (set.completedAt === null || (set.setKind === 'warmup' && !isPr)) continue;
        sets.push({ weightKg: set.weightKg, reps: set.reps, durationS: set.durationS, distanceM: set.distanceM, isPr });
      }
    }
    // Like loadExercisePrBaselines: a session with a weighted set gives weighted history, and one
    // with a bodyweight set without extra weight gives unweighted history (each kind's first session has no PR).
    baseline = {
      ...state,
      hasHistory: state.hasHistory || state.bestWeightKg !== null,
      hasUnweightedHistory: state.hasUnweightedHistory || state.bestRepsWithoutWeight !== null,
      hasE1rmHistory: state.hasE1rmHistory || state.bestE1rmKg !== null,
    };

    if (type !== undefined && sets.length > 0) {
      rows.push({ workoutId: workout.id, date: workout.startedAt, type, sets });
    }
  }

  return rows.reverse();
}
