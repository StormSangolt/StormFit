/** What the shared picture of a workout says. Pure: the drawing is in `ShareCard`. */
import { type WindStep, windStepForSets } from '@/lib/isobars';
import { isAssisted, isWorkingSet } from '@/lib/setRules';
import { formatVolume, type WeightUnit } from '@/lib/weight';
import type { ExerciseType } from '@/db/schema';

import { formatElapsed } from './format';
import { formatPreviousSet, setFieldsFor } from './setFields';
import type { WorkoutSet, WorkoutView } from './storage';
import { summarizeWorkout } from './summary';

/** Rows there is room for on the picture; with more exercises the last row says how many are left out. */
export const SHARE_ROWS = 6;
const TITLE_CHARS = 17;
/** Room for a line of text on the picture, in its own units. */
export const SHARE_TEXT_WIDTH = 912;
const NAME_CHARS = 30;
/** About one letter of a row, on the wide side, so a name and its best set never meet. */
const ROW_LETTER = 21;
const TITLE_SIZE = 82;

export interface ShareCardContent {
  /** One or two lines. */
  title: string[];
  step: WindStep;
  duration: string;
  volume: string;
  sets: string;
  exercises: { id: string; name: string; best: string }[];
  /** Exercises that did not fit. */
  more: number;
}

function cut(text: string, max: number): string {
  const letters = [...text];
  return letters.length <= max ? text : `${letters.slice(0, max - 1).join('').trimEnd()}…`;
}

/** SVG text does not wrap, so the title is broken here: at a space, into at most two lines. */
export function breakTitle(title: string, max = TITLE_CHARS): string[] {
  const text = title.trim().replace(/\s+/g, ' ');
  if ([...text].length <= max) return [text];
  const space = text.lastIndexOf(' ', max);
  if (space <= 0) return [cut(text, max)];
  return [text.slice(0, space), cut(text.slice(space + 1), max)];
}

/** Text size that fits the widest line. SVG text cannot be measured here, so letters count by kind: capitals are wider. */
export function titleSize(lines: readonly string[]): number {
  const ems = (line: string) => [...line].reduce((sum, c) => sum + (c !== c.toLowerCase() || c === '…' ? 0.9 : 0.72), 0);
  return Math.min(TITLE_SIZE, Math.floor(SHARE_TEXT_WIDTH / Math.max(1, ...lines.map(ems))));
}

/** Heaviest first (least help on assisted exercises), then most reps, longest time and longest distance. */
function bestSet(type: ExerciseType, sets: readonly WorkoutSet[]): WorkoutSet | undefined {
  const sign = isAssisted(type) ? -1 : 1;
  const rank = (s: WorkoutSet) => [sign * (s.weightKg ?? 0), s.reps ?? 0, s.durationS ?? 0, s.distanceM ?? 0];
  return [...sets].sort((a, b) => {
    const [left, right] = [rank(a), rank(b)];
    const i = left.findIndex((value, index) => value !== right[index]);
    return i < 0 ? 0 : right[i]! - left[i]!;
  })[0];
}

/** Only what was trained: no notes, body weight or name of the user, since the picture leaves the app. */
export function shareCardContent(workout: WorkoutView, fallbackTitle: string, unit: WeightUnit, locale: string): ShareCardContent {
  const summary = summarizeWorkout(workout, workout.endedAt ?? workout.startedAt);
  const separator = locale.startsWith('nb') ? ',' : '.';
  const trained = workout.exercises
    .map((exercise) => ({ exercise, done: exercise.sets.filter(isWorkingSet) }))
    .filter(({ done }) => done.length > 0);
  const shown = trained.length > SHARE_ROWS ? SHARE_ROWS - 1 : trained.length;
  return {
    title: breakTitle(workout.title?.trim() || fallbackTitle),
    step: windStepForSets(summary.workingSets),
    duration: formatElapsed(new Date(0), new Date(summary.durationS * 1000)),
    volume: formatVolume(summary.volumeKg, unit, locale),
    sets: String(summary.workingSets),
    exercises: trained.slice(0, shown).map(({ exercise, done }) => {
      const best = bestSet(exercise.type, done);
      const text = best ? formatPreviousSet(setFieldsFor(exercise.type), best, separator, true, unit, isAssisted(exercise.type)) : '';
      const room = Math.floor(SHARE_TEXT_WIDTH / ROW_LETTER) - text.length - 1;
      return { id: exercise.id, name: cut(exercise.name, Math.min(NAME_CHARS, room)), best: text };
    }),
    more: trained.length - shown,
  };
}
