import type { AppError } from '@/lib/result';

export const PROFILE_ERRORS = {
  exportFailed: {
    code: 'SP-PROFILE-001',
    meaning: 'Writing, saving or sharing an export file (CSV or JSON) failed unexpectedly',
  },
  bodyWeightInvalid: {
    code: 'SP-PROFILE-002',
    meaning: 'Body weight is missing, not a number or outside the allowed range',
  },
  bodyWeightFutureDate: {
    code: 'SP-PROFILE-003',
    meaning: 'Body weight date is after today',
  },
  bodyWeightNotFound: {
    code: 'SP-PROFILE-004',
    meaning: 'Body weight entry to delete does not exist for this user',
  },
  bodyWeightSaveFailed: {
    code: 'SP-PROFILE-005',
    meaning: 'Saving or deleting a body weight entry in the local database failed unexpectedly',
  },
} as const satisfies Record<string, AppError>;
