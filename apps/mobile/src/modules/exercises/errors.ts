import type { AppError } from '@/lib/result';

export const EXERCISES_ERRORS = {
  notFound: {
    code: 'SP-EXERCISES-001',
    meaning: 'The exercise is not in the local exercise library',
  },
  moveStarterFailed: {
    code: 'SP-EXERCISES-002',
    meaning: 'Moving workouts and routines from starter exercises to the Hevy exercises failed',
  },
} as const satisfies Record<string, AppError>;
