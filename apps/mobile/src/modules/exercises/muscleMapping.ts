import { type AnatomySlug, NEUTRAL_ANATOMY_SLUGS } from './muscleAnatomy';
import type { AppTheme, HeatSteps } from '@/lib/theme';

import { type MuscleGroup, muscleGroups } from './search';

export type BodySide = 'front' | 'back';

export interface MusclePalette {
  readonly cardBackground: string;
  readonly cardBorder: string;
  readonly outline: string;
  readonly inactiveMuscle: string;
  readonly neutralBody: string;
  readonly muscleStroke: string;
  /** Stroke around the selected muscle: the theme primary color. */
  readonly selectedStroke: string;
  readonly primary: string;
  readonly secondary: string;
  readonly badgeBackground: string;
  readonly badgeBorder: string;
  readonly badgeIcon: string;
  /** Five-step heat scale from lowest (>0) to highest (1.0) intensity, from the chosen accent. */
  readonly heatSteps: HeatSteps;
}

/**
 * Builds the muscle map palette from the app theme, so the map follows the chosen accent color and
 * light/dark mode. Primary muscles use the strongest heat step, secondary muscles the middle one.
 */
export function getMusclePalette(theme: AppTheme): MusclePalette {
  const { colors, heatSteps } = theme;
  return {
    cardBackground: colors.mapBackground,
    cardBorder: colors.border,
    outline: colors.mapOutline,
    inactiveMuscle: colors.mapInactive,
    neutralBody: colors.mapNeutral,
    muscleStroke: colors.mapStroke,
    selectedStroke: colors.primary,
    primary: heatSteps[4],
    secondary: heatSteps[2],
    badgeBackground: colors.surface,
    badgeBorder: colors.border,
    badgeIcon: colors.textMuted,
    heatSteps,
  };
}

/**
 * Exhaustive mapping from Hevy's 20 muscle group keys to our anatomical SVG slugs.
 */
export const MUSCLE_TO_ANATOMY: Record<MuscleGroup, readonly AnatomySlug[]> = {
  chest: ['chest'],
  shoulders: ['deltoids'],
  triceps: ['triceps'],
  biceps: ['biceps'],
  forearms: ['forearm'],
  lats: ['upper-back'],
  upper_back: ['upper-back'],
  traps: ['trapezius'],
  lower_back: ['lower-back'],
  abdominals: ['abs', 'obliques'],
  quadriceps: ['quadriceps'],
  hamstrings: ['hamstring'],
  glutes: ['gluteal'],
  calves: ['calves'],
  abductors: ['gluteal'],
  adductors: ['adductors'],
  neck: ['neck'],
  full_body: [
    'chest',
    'deltoids',
    'biceps',
    'triceps',
    'abs',
    'obliques',
    'upper-back',
    'lower-back',
    'quadriceps',
    'hamstring',
    'gluteal',
    'calves',
  ],
  cardio: ['quadriceps', 'hamstring', 'calves', 'gluteal', 'abs'],
  other: [],
};

const BACK_DOMINANT_MUSCLES: ReadonlySet<MuscleGroup> = new Set<MuscleGroup>([
  'lats',
  'upper_back',
  'traps',
  'lower_back',
  'triceps',
  'hamstrings',
  'glutes',
  'calves',
  'abductors',
]);

const KNOWN_MUSCLES: ReadonlySet<string> = new Set<string>(muscleGroups);

function isMuscleGroup(value: string): value is MuscleGroup {
  return KNOWN_MUSCLES.has(value);
}

const AGGREGATE_MUSCLES: ReadonlySet<MuscleGroup> = new Set<MuscleGroup>(['full_body', 'cardio', 'other']);

/** Hevy muscle groups drawn on the muscle map (in `muscleGroups` order); full_body, cardio and other are not. */
export const MAP_MUSCLE_GROUPS: readonly MuscleGroup[] = muscleGroups.filter(
  (muscle) => !AGGREGATE_MUSCLES.has(muscle) && MUSCLE_TO_ANATOMY[muscle].length > 0,
);

/** Specific Hevy muscle groups (in `muscleGroups` order) that map to each anatomical slug. */
const MUSCLES_FOR_SLUG: ReadonlyMap<AnatomySlug, readonly MuscleGroup[]> = (() => {
  const map = new Map<AnatomySlug, MuscleGroup[]>();
  for (const muscle of muscleGroups) {
    if (AGGREGATE_MUSCLES.has(muscle)) continue;
    for (const slug of MUSCLE_TO_ANATOMY[muscle]) {
      const list = map.get(slug);
      if (list) list.push(muscle);
      else map.set(slug, [muscle]);
    }
  }
  return map;
})();

/**
 * The Hevy muscle group shown on an anatomical slug, or null for decorative body parts.
 * When multiple groups share a slug (e.g. `lats` and `upper_back` on `upper-back`) and
 * `intensities` is given, prefers the active group with the highest intensity.
 */
export function muscleForAnatomySlug(
  slug: AnatomySlug,
  intensities?: Partial<Record<MuscleGroup, number>>,
): MuscleGroup | null {
  const candidates = MUSCLES_FOR_SLUG.get(slug);
  if (!candidates || candidates.length === 0) return null;
  if (!intensities || candidates.length === 1) return candidates[0]!;
  let best = candidates[0]!;
  let bestScore = clampIntensity(intensities[best] ?? 0);
  for (let i = 1; i < candidates.length; i++) {
    const candidate = candidates[i]!;
    const score = clampIntensity(intensities[candidate] ?? 0);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

export type AnatomyHighlights = Partial<Record<AnatomySlug, number>>;

export const PRIMARY_INTENSITY = 1;
export const SECONDARY_INTENSITY = 0.5;

function clampIntensity(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Builds per-anatomy-slug highlight intensities (0..1) for an exercise.
 * Primary muscles get 1.0 and take precedence over secondary muscles (0.5).
 */
export function buildExerciseHighlights(
  primaryMuscles: readonly string[],
  secondaryMuscles: readonly string[] = [],
): AnatomyHighlights {
  const highlights: AnatomyHighlights = {};

  for (const muscle of secondaryMuscles) {
    if (!isMuscleGroup(muscle)) continue;
    for (const slug of MUSCLE_TO_ANATOMY[muscle]) {
      highlights[slug] = Math.max(highlights[slug] ?? 0, SECONDARY_INTENSITY);
    }
  }

  for (const muscle of primaryMuscles) {
    if (!isMuscleGroup(muscle)) continue;
    for (const slug of MUSCLE_TO_ANATOMY[muscle]) {
      highlights[slug] = PRIMARY_INTENSITY;
    }
  }

  return highlights;
}

/**
 * Maps normalized muscle-group heatmap intensities (0..1) onto anatomical slugs.
 * When multiple Hevy groups share a slug (e.g. lats & upper_back), the maximum wins.
 */
export function buildMuscleHeatmap(intensities: Partial<Record<MuscleGroup, number>>): AnatomyHighlights {
  const highlights: AnatomyHighlights = {};

  for (const [muscle, raw] of Object.entries(intensities)) {
    if (raw === undefined || !isMuscleGroup(muscle)) continue;
    const clamped = clampIntensity(raw);
    if (clamped <= 0) continue;
    for (const slug of MUSCLE_TO_ANATOMY[muscle]) {
      highlights[slug] = Math.max(highlights[slug] ?? 0, clamped);
    }
  }

  return highlights;
}

/**
 * Chooses whether the front or back silhouette best showcases an exercise's target muscles.
 */
export function preferredBodySide(
  primaryMuscles: readonly string[],
  secondaryMuscles: readonly string[] = [],
): BodySide {
  const check = (list: readonly string[]): BodySide | null => {
    let frontCount = 0;
    let backCount = 0;
    for (const muscle of list) {
      if (!isMuscleGroup(muscle) || muscle === 'other') continue;
      if (BACK_DOMINANT_MUSCLES.has(muscle)) backCount += 1;
      else frontCount += 1;
    }
    if (frontCount === 0 && backCount === 0) return null;
    return backCount > frontCount ? 'back' : 'front';
  };

  return check(primaryMuscles) ?? check(secondaryMuscles) ?? 'front';
}

/**
 * Resolves the fill color for a single anatomical SVG slug given its intensity (0..1) and theme palette.
 */
export function resolvePartFill(
  slug: AnatomySlug,
  intensity: number | undefined,
  palette: MusclePalette,
): string {
  const value = intensity === undefined ? 0 : clampIntensity(intensity);
  if (value > 0) {
    const index =
      value >= 1
        ? palette.heatSteps.length - 1
        : Math.min(palette.heatSteps.length - 1, Math.floor(value * palette.heatSteps.length));
    return palette.heatSteps[index] ?? palette.primary;
  }

  if (NEUTRAL_ANATOMY_SLUGS.has(slug)) {
    return palette.neutralBody;
  }

  return palette.inactiveMuscle;
}
