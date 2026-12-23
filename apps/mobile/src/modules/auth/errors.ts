import type { AppError } from '@/lib/result';

export const AUTH_ERRORS = {
  startupFailed: { code: 'SP-AUTH-001', meaning: 'Reading the saved session at startup failed' },
  startupTimedOut: { code: 'SP-AUTH-002', meaning: 'Reading the saved session at startup did not answer in time' },
  unmappedAuthError: { code: 'SP-AUTH-003', meaning: 'Supabase Auth returned an error the app has no message for' },
  deleteAccountFailed: { code: 'SP-AUTH-004', meaning: 'The server refused or failed to delete the account' },
  deleteAccountOffline: { code: 'SP-AUTH-005', meaning: 'Deleting the account got no answer from the server' },
  // 004 and 005 are used by account deletion (#28).
  usernameTaken: { code: 'SP-AUTH-006', meaning: 'The username belongs to another user' },
  usernameInvalid: { code: 'SP-AUTH-007', meaning: 'The username has characters or a length that is not allowed' },
  usernameNetwork: { code: 'SP-AUTH-008', meaning: 'Reading or saving the username got no answer from the server' },
  usernameFailed: { code: 'SP-AUTH-009', meaning: 'The server refused or failed to read or save the username' },
} as const satisfies Record<string, AppError>;
