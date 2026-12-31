/** Error codes for the workout module (SP-WORKOUT-NNN). */
import type { AppError } from '@/lib/result';

export const WORKOUT_ERRORS = {
  setNotFound: { code: 'SP-WORKOUT-001', meaning: 'The set no longer exists' },
  notActive: { code: 'SP-WORKOUT-002', meaning: "The workout is not the user's active workout" },
  noCompletedSets: { code: 'SP-WORKOUT-003', meaning: 'A workout with no ticked sets cannot be finished' },
  exerciseNotFound: { code: 'SP-WORKOUT-004', meaning: "The exercise is not in the user's workout" },
  cannotMove: { code: 'SP-WORKOUT-005', meaning: 'The exercise is already first or last' },
  saveFailed: { code: 'SP-WORKOUT-006', meaning: 'Saving to the local database failed unexpectedly' },
  notSaved: { code: 'SP-WORKOUT-007', meaning: "The workout is not one of the user's saved workouts" },
  activeExists: { code: 'SP-WORKOUT-008', meaning: 'Another workout is already active' },
  exerciseInWorkout: { code: 'SP-WORKOUT-010', meaning: 'The exercise is already in the workout' },
  clearRejectedFailed: { code: 'SP-WORKOUT-011', meaning: 'Clearing values the server refuses from saved workouts failed unexpectedly' },
  lastSet: { code: 'SP-WORKOUT-009', meaning: "An exercise's only set cannot be deleted" },
  shareFailed: { code: 'SP-WORKOUT-012', meaning: 'Making or sharing the picture of a workout failed unexpectedly' },
} as const satisfies Record<string, AppError>;
