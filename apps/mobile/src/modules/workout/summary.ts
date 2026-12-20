/** Pure workout summary for the finish flow: duration, ticked, working and unfinished sets, and volume. */
import type { WorkoutView } from './storage';

export interface WorkoutSummary {
  durationS: number;
  /** All ticked sets (including warmups), used to know whether the workout has anything to save. */
  completedSets: number;
  /** Ticked working sets (excluding warmup sets, #150 / #152). */
  workingSets: number;
  incompleteSets: number;
  /** Sum of kg × reps over completed non-warmup sets (#150), excluding assisted exercises (#293). */
  volumeKg: number;
}

export function summarizeWorkout(w: WorkoutView, now: Date): WorkoutSummary {
  let completedSets = 0;
  let workingSets = 0;
  let incompleteSets = 0;
  let volumeKg = 0;
  for (const e of w.exercises) {
    // Assisted exercises record the helping weight: more is weaker, so it does not add volume.
    const countsVolume = e.type !== 'bodyweight_assisted';
    for (const s of e.sets) {
      if (s.completedAt === null) {
        incompleteSets++;
        continue;
      }
      completedSets++;
      if (s.setKind === 'warmup') continue;
      workingSets++;
      if (countsVolume && s.weightKg !== null && s.reps !== null) volumeKg += s.weightKg * s.reps;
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
