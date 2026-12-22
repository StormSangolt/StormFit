/** Pure per-exercise stats: estimated 1RM, best sets, session stats and rep-range distribution. */
import { isAssisted, isRecordSet, isWorkingSet, loadKg } from '@/lib/setRules';
import type { WorkoutView } from '@/modules/workout';

/** Epley 1RM loses accuracy on very high-rep sets; cap at 12 reps to match Hevy/Strong conventions. */
export const MAX_1RM_REPS = 12;

/**
 * Estimates 1-rep max using the Epley formula: `weight * (1 + reps / 30)` for `1 <= reps <= 12`.
 * Returns `weightKg` directly for 1 rep, and `null` for invalid or >12-rep sets.
 */
export function estimateOneRepMax(weightKg: number, reps: number): number | null {
  if (!Number.isFinite(weightKg) || weightKg <= 0) return null;
  if (!Number.isInteger(reps) || reps < 1 || reps > MAX_1RM_REPS) return null;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export interface BestSetRecord {
  weightKg: number;
  reps: number;
  date: Date;
}

export interface ExerciseSessionStats {
  workoutId: string;
  date: Date;
  workingSets: number;
  topWeightKg: number | null;
  bestE1rmKg: number | null;
  sessionVolumeKg: number;
  maxReps: number;
  /** True when this session set a new all-time e1RM (or top weight when e1RM is unavailable) PR. */
  isPr: boolean;
  sets: { weightKg: number | null; reps: number | null; isPr: boolean }[];
}

export interface RepRangeDistribution {
  /** 1–5 reps */
  strengthPct: number;
  /** 6–10 reps */
  hypertrophyPct: number;
  /** 11+ reps */
  endurancePct: number;
}

export interface ExerciseHistorySummary {
  exerciseId: string;
  name: string;
  bestSet: BestSetRecord | null;
  bestE1rmKg: number | null;
  bestSetVolumeKg: number;
  bestSessionVolumeKg: number;
  totalSessions: number;
  avgSetsPerSession: number;
  repDistribution: RepRangeDistribution;
  /** Newest first, filtered to the requested date range when provided. */
  sessions: ExerciseSessionStats[];
}

/**
 * Computes full exercise statistics from finished workouts (100% offline):
 * best set, Epley e1RM (working sets <= 12 reps), best set/session volume,
 * rep-range distribution and per-session history with PR markers. Warmups count only for best set,
 * e1RM and the session's PR mark (#145), and never for assisted exercises. Volume and e1RM count
 * body weight (`loadKg`, #59); assisted exercises have no e1RM.
 */
export function summarizeExerciseHistory(
  workouts: readonly WorkoutView[],
  exerciseId: string,
  range?: { from: Date; to: Date },
): ExerciseHistorySummary | null {
  // Process chronologically (oldest first) so PR flags reflect true historical progression.
  const chronological = [...workouts].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());

  let name = '';
  let bestSet: BestSetRecord | null = null;
  let bestE1rmKg: number | null = null;
  let bestSetVolumeKg = 0;
  let bestSessionVolumeKg = 0;
  let totalWorkingSets = 0;
  let strengthCount = 0;
  let hypertrophyCount = 0;
  let enduranceCount = 0;
  let runningPrScore = 0;
  let hasSets = false;

  const allSessions: ExerciseSessionStats[] = [];

  for (const w of chronological) {
    const matching = w.exercises.filter((e) => e.exerciseId === exerciseId);
    if (matching.length === 0) continue;
    const type = matching[0]!.type;
    const e1rmOf = (load: number | null, reps: number) =>
      load === null || isAssisted(type) ? null : estimateOneRepMax(load, reps);

    const counted = matching.flatMap((e) => {
      if (!name) name = e.name;
      return e.sets.filter((s) => isRecordSet(s, e.type));
    });
    if (counted.length === 0) continue;
    hasSets = true;
    let sessionIsPr = false;

    // A warmup can be the best set or e1RM, but adds no volume, reps or set count.
    const recordSet = (weightKg: number | null, load: number | null, reps: number): boolean => {
      if (
        weightKg !== null &&
        weightKg > 0 &&
        (!bestSet || weightKg > bestSet.weightKg || (weightKg === bestSet.weightKg && reps > bestSet.reps))
      ) {
        bestSet = { weightKg, reps, date: w.startedAt };
      }
      const e1rm = e1rmOf(load, reps);
      if (e1rm === null) return false;
      if (bestE1rmKg === null || e1rm > bestE1rmKg) bestE1rmKg = e1rm;
      if (e1rm <= runningPrScore) return false;
      runningPrScore = e1rm;
      sessionIsPr = true;
      return true;
    };

    let sessionTopWeight: number | null = null;
    let sessionBestE1rm: number | null = null;
    let sessionVolume = 0;
    let sessionMaxReps = 0;
    const setSummaries: ExerciseSessionStats['sets'] = [];

    for (const s of counted) {
      const load = loadKg(type, s.weightKg, w.bodyWeightKg);
      const reps = s.reps ?? 0;
      const setIsPr = recordSet(s.weightKg, load, reps);
      if (!isWorkingSet(s)) continue;

      if (reps > 0) {
        if (reps <= 5) strengthCount += 1;
        else if (reps <= 10) hypertrophyCount += 1;
        else enduranceCount += 1;
        if (reps > sessionMaxReps) sessionMaxReps = reps;
      }

      if (s.weightKg !== null && s.weightKg > 0) {
        if (sessionTopWeight === null || s.weightKg > sessionTopWeight) sessionTopWeight = s.weightKg;
      }
      if (load !== null && load > 0) {
        const setVol = Math.round(load * reps * 10) / 10;
        sessionVolume = Math.round((sessionVolume + setVol) * 10) / 10;
        if (setVol > bestSetVolumeKg) bestSetVolumeKg = setVol;

        const e1rm = e1rmOf(load, reps);
        if (e1rm !== null && (sessionBestE1rm === null || e1rm > sessionBestE1rm)) sessionBestE1rm = e1rm;
      }

      setSummaries.push({ weightKg: s.weightKg, reps: s.reps, isPr: setIsPr });
    }
    // Only warmups: they can hold a record, but it is not a session with working sets.
    if (setSummaries.length === 0) continue;

    if (sessionVolume > bestSessionVolumeKg) bestSessionVolumeKg = sessionVolume;
    totalWorkingSets += setSummaries.length;

    allSessions.push({
      workoutId: w.id,
      date: w.startedAt,
      workingSets: setSummaries.length,
      topWeightKg: sessionTopWeight,
      bestE1rmKg: sessionBestE1rm,
      sessionVolumeKg: sessionVolume,
      maxReps: sessionMaxReps,
      isPr: sessionIsPr,
      sets: setSummaries,
    });
  }

  if (!hasSets) return null;

  const repTotal = strengthCount + hypertrophyCount + enduranceCount;
  const strengthPct = repTotal > 0 ? Math.round((strengthCount / repTotal) * 100) : 0;
  const hypertrophyPct = repTotal > 0 ? Math.round((hypertrophyCount / repTotal) * 100) : 0;
  const endurancePct = repTotal > 0 ? Math.max(0, 100 - strengthPct - hypertrophyPct) : 0;

  const filteredSessions = range
    ? allSessions.filter((s) => s.date.getTime() >= range.from.getTime() && s.date.getTime() <= range.to.getTime())
    : allSessions;

  return {
    exerciseId,
    name,
    bestSet,
    bestE1rmKg,
    bestSetVolumeKg,
    bestSessionVolumeKg,
    totalSessions: allSessions.length,
    avgSetsPerSession: allSessions.length > 0 ? Math.round((totalWorkingSets / allSessions.length) * 10) / 10 : 0,
    repDistribution: { strengthPct, hypertrophyPct, endurancePct },
    sessions: [...filteredSessions].reverse(),
  };
}

export type ExerciseSortKey = 'recent' | 'sessions' | 'e1rm' | 'az';

export interface LoggedExerciseOverview {
  exerciseId: string;
  name: string;
  lastDate: Date;
  totalSessions: number;
  bestSet: BestSetRecord | null;
  bestE1rmKg: number | null;
  /** Last up to 6 e1RM values (oldest to newest) for sparkline previews. */
  sparkline: number[];
}

/** Lists all exercises the user has logged at least one completed working set for, sorted by `sortBy`. */
export function listLoggedExercises(
  workouts: readonly WorkoutView[],
  sortBy: ExerciseSortKey = 'recent',
): LoggedExerciseOverview[] {
  const exerciseIds = new Set<string>();
  for (const w of workouts) {
    for (const e of w.exercises) exerciseIds.add(e.exerciseId);
  }

  const items: LoggedExerciseOverview[] = [];
  for (const id of exerciseIds) {
    const summary = summarizeExerciseHistory(workouts, id);
    if (!summary || summary.sessions.length === 0) continue;
    const sparkline = [...summary.sessions]
      .reverse()
      .map((s) => s.bestE1rmKg ?? s.topWeightKg ?? 0)
      .filter((v) => v > 0)
      .slice(-6);

    items.push({
      exerciseId: id,
      name: summary.name,
      lastDate: summary.sessions[0]!.date,
      totalSessions: summary.totalSessions,
      bestSet: summary.bestSet,
      bestE1rmKg: summary.bestE1rmKg,
      sparkline,
    });
  }

  return items.sort((a, b) => {
    switch (sortBy) {
      case 'recent':
        return b.lastDate.getTime() - a.lastDate.getTime() || a.name.localeCompare(b.name);
      case 'sessions':
        return b.totalSessions - a.totalSessions || a.name.localeCompare(b.name);
      case 'e1rm':
        return (b.bestE1rmKg ?? 0) - (a.bestE1rmKg ?? 0) || a.name.localeCompare(b.name);
      case 'az':
        return a.name.localeCompare(b.name);
    }
  });
}
