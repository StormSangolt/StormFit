/** Pure workout summary for the finish flow: duration, ticked, working and unfinished sets, and volume. */
import { isWorkingSet, loadKg } from '@/lib/setRules';

import type { WorkoutView } from './storage';

export interface WorkoutSummary {
  durationS: number;
  /** All ticked sets (including warmups), used to know whether the workout has anything to save. */
  completedSets: number;
  /** Ticked working sets (excluding warmup sets, #150 / #152). */
  workingSets: number;
  incompleteSets: number;
  /** Sum of load × reps over completed non-warmup sets (#150); the load includes body weight (`loadKg`, #59). */
  volumeKg: number;
}

export function summarizeWorkout(w: WorkoutView, now: Date): WorkoutSummary {
  let completedSets = 0;
  let workingSets = 0;
  let incompleteSets = 0;
  let volumeKg = 0;
  for (const e of w.exercises) {
    for (const s of e.sets) {
      if (s.completedAt === null) {
        incompleteSets++;
        continue;
      }
      completedSets++;
      if (!isWorkingSet(s)) continue;
      workingSets++;
      const load = loadKg(e.type, s.weightKg, w.bodyWeightKg);
      if (load !== null && s.reps !== null) volumeKg += load * s.reps;
    }
  }
  const end = w.endedAt ?? now;
  return {
    durationS: Math.max(0, Math.round((end.getTime() - w.startedAt.getTime()) / 1000)),
    completedSets,
    workingSets,
    incompleteSets,
    volumeKg: Math.round(volumeKg * 100) / 100,
  };
}
