import type { AppError } from '@/lib/result';

export const AUTH_ERRORS = {
  startupFailed: { code: 'SP-AUTH-001', meaning: 'Reading the saved session at startup failed' },
  startupTimedOut: { code: 'SP-AUTH-002', meaning: 'Reading the saved session at startup did not answer in time' },
  unmappedAuthError: { code: 'SP-AUTH-003', meaning: 'Supabase Auth returned an error the app has no message for' },
} as const satisfies Record<string, AppError>;
