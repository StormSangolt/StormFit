/** Pure set counts per muscle (primary and secondary muscles weighted), normalized and ranked. */
import { and, eq, gte, isNotNull, lte } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, type SetKind, sets, workoutExercises, workouts } from '@/db/schema';

import { muscleBalance, type MuscleBalance } from './muscleBalance';

export const PRIMARY_SET_WEIGHT = 1;
export const SECONDARY_SET_WEIGHT = 0.5;

export interface MuscleSetEntry {
  primaryMuscles: readonly string[];
  secondaryMuscles: readonly string[];
  setKind: SetKind;
  completedAt: Date | null;
}

export type MuscleCounts = Record<string, number>;

/**
 * Counts effective working sets per muscle: primary = 1 set, secondary = 0.5 set.
 * Warmup sets and unticked (incomplete) sets are excluded.
 */
export function countMuscleSets(entries: readonly MuscleSetEntry[]): MuscleCounts {
  const counts: MuscleCounts = {};

  for (const entry of entries) {
    if (entry.setKind === 'warmup' || entry.completedAt === null) continue;

    const seenPrimary = new Set<string>();
    for (const muscle of entry.primaryMuscles) {
      if (!muscle || seenPrimary.has(muscle)) continue;
      seenPrimary.add(muscle);
      counts[muscle] = (counts[muscle] ?? 0) + PRIMARY_SET_WEIGHT;
    }

    const seenSecondary = new Set<string>();
    for (const muscle of entry.secondaryMuscles) {
      if (!muscle || seenPrimary.has(muscle) || seenSecondary.has(muscle)) continue;
      seenSecondary.add(muscle);
      counts[muscle] = (counts[muscle] ?? 0) + SECONDARY_SET_WEIGHT;
    }
  }

  return counts;
}

/** Normalizes muscle set counts onto 0..1 intensities relative to the highest count. */
export function normalizeMuscleCounts(counts: Readonly<MuscleCounts>): Record<string, number> {
  let max = 0;
  for (const val of Object.values(counts)) {
    if (val > max) max = val;
  }
  if (max <= 0) return {};

  const normalized: Record<string, number> = {};
  for (const [muscle, val] of Object.entries(counts)) {
    if (val > 0) normalized[muscle] = Math.min(1, val / max);
  }
  return normalized;
}

export interface RankedMuscle {
  muscle: string;
  sets: number;
}

/** Sorts muscles from highest to lowest set count (alphabetical tie-break for determinism). */
export function rankMuscleCounts(counts: Readonly<MuscleCounts>): RankedMuscle[] {
  return Object.entries(counts)
    .filter(([, value]) => value > 0)
    .map(([muscle, value]) => ({ muscle, sets: value }))
    .sort((a, b) => (b.sets !== a.sets ? b.sets - a.sets : a.muscle.localeCompare(b.muscle)));
}

export interface MuscleTrainingSummary {
  /** Trained muscles with the most sets, highest first. */
  most: RankedMuscle[];
  /** Muscles from `allMuscles` not in `most`, fewest sets first; untrained muscles count as 0 sets. */
  least: RankedMuscle[];
}

/**
 * «Mest trent» and «Lite trent» for the heatmap. «Mest trent» lists only trained muscles; «Lite trent»
 * considers every muscle in `allMuscles` (the muscles drawn on the map), so untrained ones rank lowest.
 * A muscle never sits in both lists. Ties break alphabetically by key.
 */
export function summarizeMuscleTraining(
  counts: Readonly<MuscleCounts>,
  allMuscles: readonly string[],
  size: number,
): MuscleTrainingSummary {
  const most = rankMuscleCounts(counts).slice(0, size);
  const inMost = new Set(most.map((m) => m.muscle));
  const least = [...new Set(allMuscles)]
    .filter((muscle) => !inMost.has(muscle))
    .map((muscle) => {
      const value = counts[muscle] ?? 0;
      return { muscle, sets: Number.isFinite(value) && value > 0 ? value : 0 };
    })
    .sort((a, b) => (a.sets !== b.sets ? a.sets - b.sets : a.muscle.localeCompare(b.muscle)))
    .slice(0, size);
  return { most, least };
}

export { BALANCE_REGIONS, type BalanceRegion } from './muscleBalance';
export type MuscleBalanceSummary = MuscleBalance;

/** @deprecated Use `muscleBalance` from `./muscleBalance` instead. */
export function summarizeMuscleBalance(counts: Readonly<MuscleCounts>): MuscleBalanceSummary {
  return muscleBalance(counts);
}

export interface MuscleExerciseContribution {
  exerciseId: string;
  name: string;
  role: 'primary' | 'secondary';
  workingSets: number;
  effectiveSets: number;
}

export interface RangeMuscleStats {
  counts: MuscleCounts;
  normalized: Record<string, number>;
  workingSets: number;
  exercisesByMuscle: Record<string, MuscleExerciseContribution[]>;
}

/**
 * Reads finished workouts in `[from, to]` from local SQLite and computes per-muscle
 * set counts, normalized heatmap intensities, and per-muscle exercise breakdowns (100% offline).
 */
export function loadMuscleCountsForRange(
  db: AppDb,
  userId: string,
  range: { from: Date; to: Date },
): RangeMuscleStats {
  const rows = db
    .select({
      exerciseId: exercises.id,
      exerciseName: exercises.name,
      primaryMuscles: exercises.primaryMuscles,
      secondaryMuscles: exercises.secondaryMuscles,
      setKind: sets.setKind,
      completedAt: sets.completedAt,
    })
    .from(sets)
    .innerJoin(workoutExercises, eq(sets.workoutExerciseId, workoutExercises.id))
    .innerJoin(workouts, eq(workoutExercises.workoutId, workouts.id))
    .innerJoin(exercises, eq(workoutExercises.exerciseId, exercises.id))
    .where(
      and(
        eq(workouts.userId, userId),
        isNotNull(workouts.endedAt),
        gte(workouts.startedAt, range.from),
        lte(workouts.startedAt, range.to),
      ),
    )
    .all();

  const entries: MuscleSetEntry[] = [];
  let workingSets = 0;

  // Map<muscle, Map<exerciseId, MuscleExerciseContribution>>
  const contribByMuscle = new Map<string, Map<string, MuscleExerciseContribution>>();

  const addContribution = (
    muscle: string,
    exerciseId: string,
    name: string,
    role: 'primary' | 'secondary',
    weight: number,
  ) => {
    let byEx = contribByMuscle.get(muscle);
    if (!byEx) {
      byEx = new Map();
      contribByMuscle.set(muscle, byEx);
    }
    const existing = byEx.get(exerciseId);
    if (existing) {
      existing.workingSets += 1;
      existing.effectiveSets += weight;
      if (role === 'primary') existing.role = 'primary';
    } else {
      byEx.set(exerciseId, { exerciseId, name, role, workingSets: 1, effectiveSets: weight });
    }
  };

  for (const r of rows) {
    entries.push({
      primaryMuscles: r.primaryMuscles,
      secondaryMuscles: r.secondaryMuscles,
      setKind: r.setKind,
      completedAt: r.completedAt,
    });
    if (r.setKind === 'warmup' || r.completedAt === null) continue;
    workingSets += 1;

    const seenPrimary = new Set<string>();
    for (const m of r.primaryMuscles) {
      if (!m || seenPrimary.has(m)) continue;
      seenPrimary.add(m);
      addContribution(m, r.exerciseId, r.exerciseName, 'primary', PRIMARY_SET_WEIGHT);
    }
    const seenSecondary = new Set<string>();
    for (const m of r.secondaryMuscles) {
      if (!m || seenPrimary.has(m) || seenSecondary.has(m)) continue;
      seenSecondary.add(m);
      addContribution(m, r.exerciseId, r.exerciseName, 'secondary', SECONDARY_SET_WEIGHT);
    }
  }

  const counts = countMuscleSets(entries);
  const exercisesByMuscle: Record<string, MuscleExerciseContribution[]> = {};
  for (const [muscle, byEx] of contribByMuscle.entries()) {
    exercisesByMuscle[muscle] = Array.from(byEx.values()).sort((a, b) =>
      b.effectiveSets !== a.effectiveSets ? b.effectiveSets - a.effectiveSets : a.name.localeCompare(b.name),
    );
  }

  return {
    counts,
    normalized: normalizeMuscleCounts(counts),
    workingSets,
    exercisesByMuscle,
  };
}
