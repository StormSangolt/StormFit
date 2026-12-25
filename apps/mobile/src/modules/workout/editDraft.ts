/**
 * Editing a saved workout (#23) happens on a copy in memory: nothing is written
 * until «Lagre», and «Avbryt» leaves the workout as it was. Pure functions.
 */
import type { ExerciseType, Visibility } from '@/db/schema';

import type { ExerciseArtworkData, SetValues, WorkoutSet, WorkoutView } from './types';
import { emptySet } from './writes';

export interface DraftExercise {
  id: string;
  exerciseId: string;
  name: string;
  type: ExerciseType;
  artwork: ExerciseArtworkData;
  notes: string | null;
  sets: WorkoutSet[];
}

export interface EditDraft {
  workoutId: string;
  /** Who can see the workout (#12). */
  visibility: Visibility;
  exercises: DraftExercise[];
  /**
   * What the editor opened with. «Lagre» deletes only these exercises and sets when
   * they are gone from the draft, and writes the visibility only when it was changed
   * here, so what a sync brings while the editor is open is kept.
   */
  baseline: { itemIds: string[]; setIds: string[]; visibility: Visibility };
}

/** An exercise the user picked to add: what the editor needs to show it. */
export interface ExerciseInfo {
  exerciseId: string;
  name: string;
  type: ExerciseType;
  artwork: ExerciseArtworkData;
}

export function draftFromView(view: WorkoutView): EditDraft {
  return {
    workoutId: view.id,
    visibility: view.visibility,
    exercises: view.exercises.map((e) => ({
      id: e.id,
      exerciseId: e.exerciseId,
      name: e.name,
      type: e.type,
      artwork: e.artwork,
      notes: e.notes,
      sets: e.sets.map((s) => ({ ...s })),
    })),
    baseline: {
      itemIds: view.exercises.map((e) => e.id),
      setIds: view.exercises.flatMap((e) => e.sets.map((s) => s.id)),
      visibility: view.visibility,
    },
  };
}

const mapExercise = (draft: EditDraft, exerciseItemId: string, fn: (e: DraftExercise) => DraftExercise): EditDraft => ({
  ...draft,
  exercises: draft.exercises.map((e) => (e.id === exerciseItemId ? fn(e) : e)),
});

const renumber = (list: WorkoutSet[]) => list.map((s, position) => (s.position === position ? s : { ...s, position }));

/** Changes a set's values; with `completed`, ticks (at `now`) or unticks it. */
export function changeDraftSet(
  draft: EditDraft,
  setId: string,
  values: Partial<SetValues> & { setKind?: WorkoutSet['setKind'] },
  completed: boolean | undefined,
  now: Date,
): EditDraft {
  return {
    ...draft,
    exercises: draft.exercises.map((e) =>
      e.sets.some((s) => s.id === setId)
        ? {
            ...e,
            sets: e.sets.map((s) => {
              if (s.id !== setId) return s;
              const next = { ...s, ...values };
              if (completed !== undefined) next.completedAt = completed ? (s.completedAt ?? now) : null;
              return next;
            }),
          }
        : e,
    ),
  };
}

/** Adds a set after the last one, with the last set's values, ticked (a saved workout holds done sets). */
export function addDraftSet(draft: EditDraft, exerciseItemId: string, newId: string, now: Date): EditDraft {
  return mapExercise(draft, exerciseItemId, (e) => {
    const last = e.sets[e.sets.length - 1];
    const set = emptySet(newId, e.sets.length);
    if (last) {
      set.weightKg = last.weightKg;
      set.reps = last.reps;
      set.durationS = last.durationS;
      set.distanceM = last.distanceM;
    }
    set.completedAt = now;
    return { ...e, sets: [...e.sets, set] };
  });
}

/** Removes a set and renumbers the rest. An exercise's only set stays (remove the exercise instead). */
export function removeDraftSet(draft: EditDraft, setId: string): EditDraft {
  return {
    ...draft,
    exercises: draft.exercises.map((e) =>
      e.sets.length > 1 && e.sets.some((s) => s.id === setId) ? { ...e, sets: renumber(e.sets.filter((s) => s.id !== setId)) } : e,
    ),
  };
}

export function removeDraftExercise(draft: EditDraft, exerciseItemId: string): EditDraft {
  return { ...draft, exercises: draft.exercises.filter((e) => e.id !== exerciseItemId) };
}

export function changeDraftVisibility(draft: EditDraft, visibility: Visibility): EditDraft {
  return { ...draft, visibility };
}

export function changeDraftNotes(draft: EditDraft, exerciseItemId: string, notes: string): EditDraft {
  return mapExercise(draft, exerciseItemId, (e) => ({ ...e, notes }));
}

/** Appends exercises, each with one empty, unticked set to fill in. */
export function addDraftExercises(draft: EditDraft, picked: readonly ExerciseInfo[], newId: () => string): EditDraft {
  // An exercise is in a workout once (#146).
  const seen = new Set(draft.exercises.map((e) => e.exerciseId));
  const added = picked.filter((p) => !seen.has(p.exerciseId) && seen.add(p.exerciseId));
  if (added.length === 0) return draft;
  return {
    ...draft,
    exercises: [
      ...draft.exercises,
      ...added.map((p) => ({ id: newId(), exerciseId: p.exerciseId, name: p.name, type: p.type, artwork: p.artwork, notes: null, sets: [emptySet(newId(), 0)] })),
    ],
  };
}
