import starterExercises from '@/assets/data/starter-exercises.json';

import type { HevyExerciseTemplate } from './library';

/**
 * Default exercise list bundled with the app. In Metro builds, `metro.config.js`
 * redirects this import to the gitignored `assets/data/hevy-exercises.json` when
 * that file exists locally (fetched via `npm run hevy:exercises`), and otherwise
 * falls back to the neutral starter list.
 */
export const BUNDLED_EXERCISES: readonly HevyExerciseTemplate[] = starterExercises as HevyExerciseTemplate[];
