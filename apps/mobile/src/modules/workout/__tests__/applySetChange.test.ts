import { applySetChange } from '../applySetChange';
import type { WorkoutView } from '../storage';

const workout = {
  exercises: [{ type: 'weight_reps', sets: [{ id: 's1', weightKg: 60, reps: 8, completedAt: new Date('2026-01-01T10:00:00Z') }] }],
} as unknown as WorkoutView;

it('Given a ticked set, when its reps are cleared, then the set is no longer done', () => {
  const next = applySetChange(workout, 's1', { reps: null });

  expect(next.exercises[0]!.sets[0]!.completedAt).toBeNull();
  expect(workout.exercises[0]!.sets[0]!.reps).toBe(8);
});
