/** Pure muscle balance: set totals per body region and push/pull percentages. */
import type { MuscleCounts } from './muscleCounts';

export type BalanceRegion = 'chest' | 'back' | 'legs' | 'shoulders' | 'arms' | 'core';

export const BALANCE_REGIONS: readonly BalanceRegion[] = ['chest', 'back', 'legs', 'shoulders', 'arms', 'core'];

const MUSCLE_TO_REGION: ReadonlyMap<string, BalanceRegion> = new Map([
  ['chest', 'chest'],
  ['lats', 'back'],
  ['upper_back', 'back'],
  ['lower_back', 'back'],
  ['traps', 'back'],
  ['quadriceps', 'legs'],
  ['hamstrings', 'legs'],
  ['glutes', 'legs'],
  ['calves', 'legs'],
  ['abductors', 'legs'],
  ['adductors', 'legs'],
  ['shoulders', 'shoulders'],
  ['biceps', 'arms'],
  ['triceps', 'arms'],
  ['forearms', 'arms'],
  ['abdominals', 'core'],
]);

const PUSH_MUSCLES: readonly string[] = ['chest', 'shoulders', 'triceps'];
const PULL_MUSCLES: readonly string[] = ['lats', 'upper_back', 'traps', 'biceps'];

export interface MuscleBalance {
  regions: Record<BalanceRegion, number>;
  upperPct: number;
  lowerPct: number;
  pushPct: number;
  pullPct: number;
}

function sumPositive(counts: Readonly<MuscleCounts>, muscles: readonly string[]): number {
  let total = 0;
  for (const muscle of muscles) {
    const value = counts[muscle];
    if (value !== undefined && value > 0) total += value;
  }
  return total;
}

function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/**
 * Summarizes raw muscle set counts into six high-level regions plus upper/lower
 * and push/pull percentage balances. Unknown muscles are ignored, and without
 * counted sets all totals and percentages are 0.
 */
export function muscleBalance(counts: Readonly<MuscleCounts>): MuscleBalance {
  const regions: Record<BalanceRegion, number> = {
    chest: 0,
    back: 0,
    legs: 0,
    shoulders: 0,
    arms: 0,
    core: 0,
  };

  for (const [muscle, value] of Object.entries(counts)) {
    const region = MUSCLE_TO_REGION.get(muscle);
    if (region !== undefined && value > 0) regions[region] += value;
  }

  const upper = regions.chest + regions.back + regions.shoulders + regions.arms;
  const lower = regions.legs;
  const upperPct = percent(upper, upper + lower);
  const lowerPct = upper + lower > 0 ? 100 - upperPct : 0;

  const push = sumPositive(counts, PUSH_MUSCLES);
  const pull = sumPositive(counts, PULL_MUSCLES);
  const pushPct = percent(push, push + pull);
  const pullPct = push + pull > 0 ? 100 - pushPct : 0;

  return {
    regions,
    upperPct,
    lowerPct,
    pushPct,
    pullPct,
  };
}
