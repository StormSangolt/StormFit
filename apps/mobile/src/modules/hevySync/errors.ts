/** Error codes for the hevySync module (SP-HEVY-NNN). */
import type { AppError } from '@/lib/result';

export const HEVY_SYNC_ERRORS = {
  offline: { code: 'SP-HEVY-001', meaning: 'A request about the Hevy key got no answer from the server' },
  requestFailed: { code: 'SP-HEVY-002', meaning: 'The server refused or failed a request about the Hevy key' },
  invalidKey: { code: 'SP-HEVY-003', meaning: 'The text cannot be a Hevy key (length, spaces or odd characters)' },
} as const satisfies Record<string, AppError>;
