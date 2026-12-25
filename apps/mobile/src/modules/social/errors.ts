/** Error codes for the social module (SP-SOCIAL-NNN). */
import type { AppError } from '@/lib/result';

export const SOCIAL_ERRORS = {
  network: { code: 'SP-SOCIAL-001', meaning: 'The server could not be reached while reading profiles or changing who the user follows' },
  readFailed: { code: 'SP-SOCIAL-002', meaning: 'The server refused or failed a request for profiles' },
  profileNotFound: { code: 'SP-SOCIAL-003', meaning: 'The profile to show does not exist' },
  followFailed: { code: 'SP-SOCIAL-004', meaning: 'The server refused or failed to read or change who the user follows' },
} as const satisfies Record<string, AppError>;
