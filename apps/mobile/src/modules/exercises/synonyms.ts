/**
 * Pure Norwegian-to-English exercise synonym expansion and search relevance ranking (#156).
 * Kept pure (no React, SQLite or network) so it works 100% offline and is easy to test.
 */

const MIN_PREFIX_LENGTH = 3;

/** Normalizes Norwegian letters so both "knebøy" and "kneboy" match consistently. */
export function normalizeSearchToken(token: string): string {
  return token
    .trim()
    .toLowerCase()
    .replace(/æ/g, 'ae')
    .replace(/ø/g, 'o')
    .replace(/å/g, 'a');
}

/**
 * Common Norwegian gym exercise names, modifiers and equipment mapped to English
 * substrings used in the bundled Hevy exercise library.
 * Keys are normalized (æ -> ae, ø -> o, å -> a).
 */
const NORWEGIAN_SYNONYMS: Readonly<Record<string, readonly string[]>> = {
  // Legs & glutes
  kneboy: ['squat'],
  frontboy: ['front squat'],
  beinpress: ['leg press'],
  benpress: ['leg press'],
  beinspark: ['leg extension'],
  larstrekk: ['leg extension'],
  larcurl: ['leg curl'],
  utfall: ['lunge'],
  bulgarsk: ['bulgarian'],
  bulgarske: ['bulgarian'],
  tahev: ['calf raise'],
  legghev: ['calf raise'],
  hoftestot: ['hip thrust'],
  rumensk: ['romanian'],
  markloft: ['deadlift'],

  // Chest
  benkpress: ['bench press'],
  benk: ['bench press'],
  skrabenk: ['incline bench press'],
  brystpress: ['chest press', 'bench press'],
  brystfly: ['chest fly', 'fly'],
  flyes: ['fly'],
  flies: ['fly'],
  armheving: ['push up'],
  armhevinger: ['push up'],
  pushups: ['push up'],

  // Back
  nedtrekk: ['lat pulldown'],
  kroppsheving: ['pull up'],
  kroppshevinger: ['pull up'],
  pullups: ['pull up'],
  chinups: ['chin up'],
  roing: ['row'],
  kabelroing: ['seated cable row', 'row'],
  stangroing: ['bent over row'],
  rygghev: ['back extension'],
  skuldertrekk: ['shrug'],

  // Shoulders
  skulderpress: ['shoulder press', 'overhead press'],
  militaerpress: ['overhead press'],
  ohp: ['overhead press'],
  sidehev: ['lateral raise'],
  fronthev: ['front raise'],
  ansiktstrekk: ['face pull'],

  // Arms
  bicepscurl: ['bicep curl'],
  hammercurl: ['hammer curl'],
  tricepspress: ['triceps pushdown', 'triceps extension'],
  nedpress: ['triceps pushdown'],
  franskpress: ['skullcrusher', 'triceps extension'],

  // Core
  planke: ['plank'],
  planken: ['plank'],
  situps: ['sit up', 'crunch'],
  beinhev: ['leg raise'],
  benhev: ['leg raise'],

  // Modifiers & equipment
  stang: ['barbell'],
  vektstang: ['barbell'],
  manual: ['dumbbell'],
  manualer: ['dumbbell'],
  hantel: ['dumbbell'],
  hantler: ['dumbbell'],
  kabel: ['cable'],
  maskin: ['machine'],
  kroppsvekt: ['bodyweight'],
  strikk: ['band'],
  skra: ['incline'],
  sittende: ['seated'],
  staende: ['standing'],
};

const SYNONYM_ENTRIES = Object.entries(NORWEGIAN_SYNONYMS);

/**
 * Norwegian and English muscle-group search terms mapped to Hevy primary muscle keys.
 * Used to filter strictly on `primary_muscles` (never secondary/stabilizer muscles).
 */
const MUSCLE_QUERY_MAP: Readonly<Record<string, readonly string[]>> = {
  bryst: ['chest'],
  chest: ['chest'],
  skulder: ['shoulders'],
  skuldre: ['shoulders'],
  shoulder: ['shoulders'],
  shoulders: ['shoulders'],
  triceps: ['triceps'],
  tricep: ['triceps'],
  biceps: ['biceps'],
  bicep: ['biceps'],
  underarm: ['forearms'],
  underarmer: ['forearms'],
  forearm: ['forearms'],
  forearms: ['forearms'],
  rygg: ['lats', 'upper_back', 'lower_back'],
  back: ['lats', 'upper_back', 'lower_back'],
  lats: ['lats'],
  lat: ['lats'],
  korsrygg: ['lower_back'],
  nakke: ['traps', 'neck'],
  traps: ['traps'],
  neck: ['neck'],
  mage: ['abdominals'],
  abdominals: ['abdominals'],
  abs: ['abdominals'],
  core: ['abdominals'],
  lar: ['quadriceps'],
  quads: ['quadriceps'],
  quadriceps: ['quadriceps'],
  hamstrings: ['hamstrings'],
  hamstring: ['hamstrings'],
  rumpe: ['glutes'],
  sete: ['glutes'],
  glutes: ['glutes'],
  glute: ['glutes'],
  legg: ['calves'],
  legger: ['calves'],
  calves: ['calves'],
  calf: ['calves'],
  bein: ['quadriceps', 'hamstrings', 'glutes', 'calves'],
  ben: ['quadriceps', 'hamstrings', 'glutes', 'calves'],
  legs: ['quadriceps', 'hamstrings', 'glutes', 'calves'],
};

/** Every Norwegian and English word the search knows, normalized. */
export const searchKeywords: readonly string[] = [...Object.keys(NORWEGIAN_SYNONYMS), ...Object.keys(MUSCLE_QUERY_MAP)];

/**
 * Returns the primary muscle group keys if the token is a Norwegian or English muscle name;
 * otherwise returns an empty list so callers fall back to exercise-name matching.
 */
export function matchMuscleQuery(rawToken: string): readonly string[] {
  const normalized = normalizeSearchToken(rawToken);
  if (!normalized) return [];
  return MUSCLE_QUERY_MAP[normalized] ?? [];
}

/**
 * Expands a single search token into itself plus any matching English synonyms.
 * Supports exact matches and prefix matches (for tokens >= 3 chars so partial typing works).
 */
export function expandSearchTerm(rawToken: string): string[] {
  const trimmed = rawToken.trim().toLowerCase();
  if (!trimmed) return [];

  const normalized = normalizeSearchToken(trimmed);
  const terms = new Set<string>([trimmed]);

  const exact = NORWEGIAN_SYNONYMS[normalized];
  if (exact) {
    for (const target of exact) terms.add(target);
    return [...terms];
  }

  if (normalized.length >= MIN_PREFIX_LENGTH) {
    for (const [key, targets] of SYNONYM_ENTRIES) {
      if (key.startsWith(normalized)) {
        for (const target of targets) terms.add(target);
      }
    }
  }

  return [...terms];
}

/**
 * Scores how directly an exercise name matches the expanded search terms:
 * 0 = name starts with a primary term (e.g. "Squat (Barbell)" for "knebøy"),
 * 1 = a word in the name starts with a term (e.g. "Front Squat"),
 * 2 = substring match elsewhere in the name.
 */
export function searchMatchRank(exerciseName: string, expandedTermGroups: readonly (readonly string[])[]): number {
  const lower = exerciseName.toLowerCase();
  let bestGroupScore = 2;

  for (const group of expandedTermGroups) {
    let groupScore = 2;
    for (const term of group) {
      if (lower.startsWith(term)) {
        groupScore = 0;
        break;
      }
      if (lower.includes(` ${term}`) || lower.includes(`(${term}`)) {
        groupScore = Math.min(groupScore, 1);
      }
    }
    if (groupScore < bestGroupScore) bestGroupScore = groupScore;
    if (bestGroupScore === 0) break;
  }

  return bestGroupScore;
}
