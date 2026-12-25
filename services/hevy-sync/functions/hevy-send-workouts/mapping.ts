/** Pure: how a workout from `workout.completed.v3` looks in Hevy. */
import type { CompletedSet, WorkoutCompletedV3Exercise, WorkoutCompletedV3Payload } from '../../../contracts/src/events.ts';
import type { HevyCustomExercise, HevySet, HevyTemplate, HevyWorkout } from './hevy.ts';

type ExerciseType = WorkoutCompletedV3Exercise['type'];

/** Hevy wants a title, and ours is optional. */
const DEFAULT_TITLE = 'StormFit';

/** Longer notes are refused by Hevy. */
const NOTE_MAX = 10_000;

const SET_TYPES: Record<CompletedSet['kind'], HevySet['type']> = {
  normal: 'normal',
  warmup: 'warmup',
  drop: 'dropset',
  failure: 'failure',
};

/**
 * Our type to the type of a new custom exercise in Hevy. Hevy has no custom exercises with floors or
 * steps, so those become time only, and the count goes in the note (see `noteFor`).
 */
const CUSTOM_TYPES: Record<ExerciseType, string> = {
  weight_reps: 'weight_reps',
  reps_only: 'reps_only',
  bodyweight_weighted: 'bodyweight_reps',
  bodyweight_assisted: 'bodyweight_assisted_reps',
  duration: 'duration',
  distance_duration: 'distance_duration',
  short_distance_weight: 'short_distance_weight',
  floors_duration: 'duration',
  steps_duration: 'duration',
};

const MUSCLES = new Set([
  'abdominals', 'shoulders', 'biceps', 'triceps', 'forearms', 'quadriceps', 'hamstrings', 'calves', 'glutes', 'abductors',
  'adductors', 'lats', 'upper_back', 'traps', 'lower_back', 'chest', 'cardio', 'neck', 'full_body', 'other',
]);
const EQUIPMENT = new Set(['none', 'barbell', 'dumbbell', 'kettlebell', 'machine', 'plate', 'resistance_band', 'suspension', 'other']);

/** The id Hevy itself gave the exercise. Our starter list has ids of its own, which Hevy does not know. */
export function libraryTemplateId(exercise: WorkoutCompletedV3Exercise): string | null {
  const id = exercise.hevyTemplateId;
  return id && !id.startsWith('starter-') ? id : null;
}

const titleKey = (title: string) => title.trim().toLowerCase().replace(/\s+/g, ' ');
/** Hevy lists the bodyweight types under other names than it takes when an exercise is made. */
const typeKey = (type: string) => CUSTOM_TYPES[type as ExerciseType] ?? type;

/** The exercise on the Hevy account with the same name and the same kind of sets, or null. */
export function findTemplate(exercise: WorkoutCompletedV3Exercise, templates: readonly HevyTemplate[]): string | null {
  const same = (t: HevyTemplate) => titleKey(t.title) === titleKey(exercise.name) && typeKey(t.type) === typeKey(exercise.type);
  return templates.find(same)?.id ?? null;
}

export function toCustomExercise(exercise: WorkoutCompletedV3Exercise): HevyCustomExercise {
  const muscles = exercise.primaryMuscles.filter((m) => MUSCLES.has(m));
  const main = muscles[0] ?? 'other';
  const others = [...muscles.slice(1), ...exercise.secondaryMuscles].filter((m) => MUSCLES.has(m) && m !== main);
  // We keep cables apart; Hevy files them under machines.
  const equipment = exercise.equipment === 'cable' ? 'machine' : (exercise.equipment ?? 'none');
  return {
    title: exercise.name,
    exercise_type: CUSTOM_TYPES[exercise.type],
    equipment_category: EQUIPMENT.has(equipment) ? equipment : 'other',
    muscle_group: main,
    other_muscles: [...new Set(others)],
  };
}

const rounded = (value: number | null) => (value === null ? null : Math.round(value));

/** Only the values the exercise type uses: a set can have others left from before. */
function toSet(type: ExerciseType, set: CompletedSet): HevySet {
  const weight = ['weight_reps', 'bodyweight_weighted', 'bodyweight_assisted', 'short_distance_weight'].includes(type);
  const reps = ['weight_reps', 'reps_only', 'bodyweight_weighted', 'bodyweight_assisted'].includes(type);
  const distance = ['distance_duration', 'short_distance_weight'].includes(type);
  const duration = ['duration', 'distance_duration', 'floors_duration', 'steps_duration'].includes(type);
  const count = ['floors_duration', 'steps_duration'].includes(type);
  return {
    type: SET_TYPES[set.kind],
    weight_kg: weight ? set.weightKg : null,
    reps: reps ? rounded(set.reps) : null,
    distance_meters: distance ? rounded(set.distanceM) : null,
    duration_seconds: duration ? rounded(set.durationS) : null,
    custom_metric: count ? set.reps : null,
  };
}

function noteFor(exercise: WorkoutCompletedV3Exercise): string {
  const own = exercise.notes?.trim() ?? '';
  const counted = exercise.type === 'floors_duration' || exercise.type === 'steps_duration';
  if (!counted || libraryTemplateId(exercise)) return own;
  const counts = exercise.sets.map((s) => s.reps ?? 0).join(', ');
  return [own, `${exercise.type === 'floors_duration' ? 'Floors' : 'Steps'}: ${counts}`].filter(Boolean).join('\n');
}

/** Whole seconds, as Hevy writes times. */
const time = (iso: string) => new Date(Math.floor(Date.parse(iso) / 1000) * 1000).toISOString().replace('.000Z', 'Z');

/** `templateIds` has an id for every exercise in the workout. */
export function toHevyWorkout(payload: WorkoutCompletedV3Payload, templateIds: ReadonlyMap<string, string>): HevyWorkout {
  return {
    title: payload.title?.trim() || DEFAULT_TITLE,
    description: payload.notes?.trim() || null,
    start_time: time(payload.startedAt),
    end_time: time(payload.endedAt),
    is_private: payload.visibility === 'private',
    exercises: payload.exercises.map((exercise) => {
      const note = noteFor(exercise);
      return {
        exercise_template_id: templateIds.get(exercise.exerciseId)!,
        superset_id: null,
        pinned_notes: note ? [{ content: note.slice(0, NOTE_MAX) }] : [],
        sets: exercise.sets.map((set) => toSet(exercise.type, set)),
      };
    }),
  };
}
