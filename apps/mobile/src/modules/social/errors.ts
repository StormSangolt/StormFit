/** Error codes for the social module (SP-SOCIAL-NNN). */
import type { AppError } from '@/lib/result';

export const SOCIAL_ERRORS = {
  network: { code: 'SP-SOCIAL-001', meaning: 'The server could not be reached while reading profiles, the feed or a workout, or changing who the user follows' },
  readFailed: { code: 'SP-SOCIAL-002', meaning: 'The server refused or failed a request for profiles' },
  profileNotFound: { code: 'SP-SOCIAL-003', meaning: 'The profile to show does not exist' },
  followFailed: { code: 'SP-SOCIAL-004', meaning: 'The server refused or failed to read or change who the user follows' },
  requestFailed: { code: 'SP-SOCIAL-005', meaning: 'The server refused or failed to read or answer the requests to follow the user' },
  privacyFailed: { code: 'SP-SOCIAL-006', meaning: 'The server refused or failed to change whether the profile is private' },
  feedFailed: { code: 'SP-SOCIAL-007', meaning: 'The server refused or failed a request for the feed or a workout in it' },
  workoutNotFound: { code: 'SP-SOCIAL-008', meaning: 'The workout to show does not exist, is private or belongs to someone the user does not follow' },
  statsFailed: { code: 'SP-SOCIAL-009', meaning: 'The server refused or failed a request for the numbers on a profile' },
  avatarFailed: { code: 'SP-SOCIAL-010', meaning: 'The server refused or failed to store or remove a profile picture' },
  avatarUnreadable: { code: 'SP-SOCIAL-011', meaning: 'The phone could not open or shrink the chosen picture' },
} as const satisfies Record<string, AppError>;
