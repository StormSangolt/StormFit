import type { AppError } from '@/lib/result';

export const EXERCISES_ERRORS = {
  notFound: {
    code: 'SP-EXERCISES-001',
    meaning: 'The exercise is not in the local exercise library',
  },
} as const satisfies Record<string, AppError>;
