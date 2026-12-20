import type { AppError } from '@/lib/result';

export const PROFILE_ERRORS = {
  exportFailed: {
    code: 'SP-PROFILE-001',
    meaning: 'Writing or sharing the exported workouts CSV failed unexpectedly',
  },
} as const satisfies Record<string, AppError>;
