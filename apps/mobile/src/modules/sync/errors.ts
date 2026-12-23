/** Error codes for the sync module (SP-SYNC-NNN). */
import type { AppError } from '@/lib/result';

export const SYNC_ERRORS = {
  pushFailed: { code: 'SP-SYNC-001', meaning: 'The server refused or did not answer a batch of queued changes' },
  unknownEntity: { code: 'SP-SYNC-002', meaning: 'A queued change names a table sync does not know' },
  adoptFailed: { code: 'SP-SYNC-003', meaning: 'Moving data saved in offline mode to the signed-in account failed' },
  pullFailed: { code: 'SP-SYNC-004', meaning: 'Fetching own workouts and routines from the server failed' },
  sessionExpired: { code: 'SP-SYNC-005', meaning: 'The server refused the session (401), and renewing it failed or did not help' },
  clearUserFailed: { code: 'SP-SYNC-006', meaning: 'Removing a deleted account\'s data from this phone failed' },
} as const satisfies Record<string, AppError>;
