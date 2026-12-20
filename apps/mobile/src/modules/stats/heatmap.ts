/** Pure: maps muscle set counts to heatmap levels. */
import type { MuscleCounts } from './muscleCounts';

export type HeatmapLevel = 0 | 1 | 2 | 3 | 4;

/**
 * Maps muscle set counts onto 0..4 heatmap levels relative to the highest count.
 * 0 = no sets, 4 = most sets, and the other levels are spread evenly between.
 * Any muscle with a positive count gets at least level 1.
 */
export function heatmapLevels(counts: Readonly<MuscleCounts>): Record<string, HeatmapLevel> {
  const entries = Object.entries(counts);
  if (entries.length === 0) return {};

  let max = 0;
  for (const [, val] of entries) {
    if (Number.isFinite(val) && val > max) max = val;
  }

  const levels: Record<string, HeatmapLevel> = {};
  for (const [muscle, val] of entries) {
    if (max > 0 && Number.isFinite(val) && val > 0) {
      levels[muscle] = Math.min(4, Math.max(1, Math.ceil((val / max) * 4))) as HeatmapLevel;
    } else {
      levels[muscle] = 0;
    }
  }
  return levels;
}
