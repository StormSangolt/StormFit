import type { HevyExerciseTemplate } from '@/modules/exercises';
import { ROUTINE_TEMPLATES } from '@/modules/routines';

/** Neutral stand-in for the local Hevy catalog: one entry per Hevy id the ready-made programs use. */
export const TEMPLATE_TEST_LIBRARY: readonly HevyExerciseTemplate[] = [
  ...new Set(ROUTINE_TEMPLATES.flatMap((program) => program.days.flatMap((day) => day.exercises.map((e) => e.hevyId)))),
].map((hevyId, i) => ({
  uuid: `f0000000-0000-4000-8000-${String(900 + i).padStart(12, '0')}`,
  id: hevyId,
  title: `Template exercise ${hevyId}`,
  type: 'weight_reps',
  primary_muscle_group: 'chest',
  secondary_muscle_groups: [],
  equipment: 'barbell',
}));
