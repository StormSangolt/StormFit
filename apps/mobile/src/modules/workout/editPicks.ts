/**
 * Hands exercises picked in the exercise picker back to the workout editor
 * (#23). The picker is its own screen, and the editor's draft lives only in
 * memory, so the pick waits here until the editor takes it.
 */
let pending: { workoutId: string; exerciseIds: string[] } | null = null;
const listeners = new Set<() => void>();

export function pickForEdit(workoutId: string, exerciseIds: readonly string[]): void {
  pending = { workoutId, exerciseIds: [...exerciseIds] };
  for (const listener of [...listeners]) listener();
}

/** The exercises picked for `workoutId`, once; empty when there are none. */
export function takePickedForEdit(workoutId: string): string[] {
  if (!pending || pending.workoutId !== workoutId) return [];
  const ids = pending.exerciseIds;
  pending = null;
  return ids;
}

/** Calls `listener` after each pick (the editor then takes it). */
export function subscribePicks(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

let inDraft: { workoutId: string; exerciseIds: string[] } | null = null;

/** Tells the picker which exercises the editor's draft has now, so it greys out those and not the saved ones. */
export function setDraftExercises(workoutId: string, exerciseIds: readonly string[]): void {
  inDraft = { workoutId, exerciseIds: [...exerciseIds] };
}

/** The exercises in the editor's draft for `workoutId`, or undefined when none was set. */
export function draftExerciseIds(workoutId: string): string[] | undefined {
  return inDraft?.workoutId === workoutId ? inDraft.exerciseIds : undefined;
}
