import type { AppError } from '@/lib/result';

export const AUTH_ERRORS = {
  startupFailed: { code: 'SP-AUTH-001', meaning: 'Reading the saved session at startup failed' },
  startupTimedOut: { code: 'SP-AUTH-002', meaning: 'Reading the saved session at startup did not answer in time' },
  unmappedAuthError: { code: 'SP-AUTH-003', meaning: 'Supabase Auth returned an error the app has no message for' },
  deleteAccountFailed: { code: 'SP-AUTH-004', meaning: 'The server refused or failed to delete the account' },
  deleteAccountOffline: { code: 'SP-AUTH-005', meaning: 'Deleting the account got no answer from the server' },
} as const satisfies Record<string, AppError>;
