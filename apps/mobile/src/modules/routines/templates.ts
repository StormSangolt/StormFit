import { BUNDLED_EXERCISES, type HevyExerciseTemplate } from '@/modules/exercises';

import { isRoutineNameTaken, type RoutineDraft } from './draft';

export type TemplateProgramId = 'pushPullLegs' | 'upperLower';
export type TemplateDayId = 'push' | 'pull' | 'legs' | 'upper' | 'lower';

export interface RoutineTemplateExercise {
  /** Hevy `exercise_template_id`, mapped to the local exercise UUID by `templateToRoutineDraft`. */
  hevyId: string;
  sets: number;
}

export interface RoutineTemplateDay {
  id: TemplateDayId;
  exercises: readonly RoutineTemplateExercise[];
}

export interface RoutineTemplateProgram {
  id: TemplateProgramId;
  days: readonly RoutineTemplateDay[];
}

/** Bundled starter programs (#34): exercises and set counts only — no weights or rep targets. */
export const ROUTINE_TEMPLATES: readonly RoutineTemplateProgram[] = [
  {
    id: 'pushPullLegs',
    days: [
      {
        id: 'push',
        exercises: [
          { hevyId: '79D0BB3A', sets: 3 },
          { hevyId: '07B38369', sets: 3 },
          { hevyId: '9237BAD1', sets: 3 },
          { hevyId: 'DE68C825', sets: 3 },
          { hevyId: '93A552C6', sets: 3 },
        ],
      },
      {
        id: 'pull',
        exercises: [
          { hevyId: '6A6C31A5', sets: 3 },
          { hevyId: '6A8D3193', sets: 3 },
          { hevyId: '0393F233', sets: 3 },
          { hevyId: '01A35BF9', sets: 3 },
          { hevyId: '091737FA', sets: 2 },
        ],
      },
      {
        id: 'legs',
        exercises: [
          { hevyId: 'D04AC939', sets: 4 },
          { hevyId: '2A48E443', sets: 3 },
          { hevyId: '629AE73D', sets: 3 },
          { hevyId: '11A123F3', sets: 3 },
          { hevyId: '47B9DF13', sets: 3 },
          { hevyId: 'EB43ADD4', sets: 2 },
        ],
      },
    ],
  },
  {
    id: 'upperLower',
    days: [
      {
        id: 'upper',
        exercises: [
          { hevyId: '79D0BB3A', sets: 3 },
          { hevyId: '6A8D3193', sets: 3 },
          { hevyId: '07B38369', sets: 3 },
          { hevyId: '6A6C31A5', sets: 3 },
          { hevyId: 'DE68C825', sets: 2 },
          { hevyId: '93A552C6', sets: 2 },
          { hevyId: '01A35BF9', sets: 2 },
        ],
      },
      {
        id: 'lower',
        exercises: [
          { hevyId: 'D04AC939', sets: 4 },
          { hevyId: '2A48E443', sets: 3 },
          { hevyId: '629AE73D', sets: 3 },
          { hevyId: '11A123F3', sets: 3 },
          { hevyId: '47B9DF13', sets: 3 },
          { hevyId: '23A48484', sets: 2 },
        ],
      },
    ],
  },
];

type ExerciseLibrary = readonly HevyExerciseTemplate[];

const indexes = new WeakMap<ExerciseLibrary, Map<string, HevyExerciseTemplate>>();

function byHevyId(library: ExerciseLibrary): Map<string, HevyExerciseTemplate> {
  let index = indexes.get(library);
  if (!index) {
    index = new Map(library.map((exercise) => [exercise.id, exercise]));
    indexes.set(library, index);
  }
  return index;
}

function bundledExercise(hevyId: string, library: ExerciseLibrary): HevyExerciseTemplate {
  const exercise = byHevyId(library).get(hevyId);
  if (!exercise) throw new Error(`Template references an unknown Hevy exercise id: ${hevyId}`);
  return exercise;
}

/**
 * Pure: the programs whose every exercise is in the library. The neutral starter list
 * (no local Hevy catalog) has none of the Hevy ids, so no programs are shown then.
 */
export function availableTemplates(library: ExerciseLibrary = BUNDLED_EXERCISES): readonly RoutineTemplateProgram[] {
  const index = byHevyId(library);
  return ROUTINE_TEMPLATES.filter((program) =>
    program.days.every((day) => day.exercises.every((exercise) => index.has(exercise.hevyId))),
  );
}

/** Display name for a template exercise, from the bundled library. */
export function templateExerciseName(hevyId: string, library: ExerciseLibrary = BUNDLED_EXERCISES): string {
  return bundledExercise(hevyId, library).title;
}

/** Pure: turns one template day into a new routine draft (no weights or rep targets). */
export function templateToRoutineDraft(
  day: RoutineTemplateDay,
  name: string,
  library: ExerciseLibrary = BUNDLED_EXERCISES,
): RoutineDraft {
  return {
    name,
    templateDayId: day.id,
    exercises: day.exercises.map((exercise) => ({
      exerciseId: bundledExercise(exercise.hevyId, library).uuid,
      targetSets: exercise.sets,
    })),
  };
}

/**
 * Pure: true when one of the routines was copied from this template day, whatever it is called now (#75).
 * A routine with the day's name also counts: copies from before `templateDayId` have only the name,
 * and a copy with a taken name could not be saved anyway (#74).
 */
export function isTemplateDayAdded(
  routines: readonly { name: string; templateDayId: string | null }[],
  day: { id?: string | null; name: string },
): boolean {
  if (day.id && routines.some((r) => r.templateDayId === day.id)) return true;
  return isRoutineNameTaken(
    routines.map((r) => r.name),
    day.name,
  );
}
