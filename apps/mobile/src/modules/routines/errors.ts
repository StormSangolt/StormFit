import type { AppError } from '@/lib/result';

export const ROUTINE_ERRORS = {
  notFound: { code: 'SP-ROUTINE-001', meaning: "The routine is not one of the user's routines" },
  nameMissing: { code: 'SP-ROUTINE-002', meaning: 'A routine needs a name' },
  noExercises: { code: 'SP-ROUTINE-003', meaning: 'A routine needs at least one exercise' },
  invalidSets: { code: 'SP-ROUTINE-004', meaning: 'Number of sets is outside the allowed range' },
  saveFailed: { code: 'SP-ROUTINE-005', meaning: 'Saving the routine to the local database failed unexpectedly' },
  // SP-ROUTINE-006 retired (rep targets removed in #222); never reuse.
  nameTaken: { code: 'SP-ROUTINE-007', meaning: 'The user already has a routine with this name' },
} as const satisfies Record<string, AppError>;
