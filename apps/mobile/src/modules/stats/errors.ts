/** Error codes for the stats module (SP-STATS-NNN). */
import type { AppError } from '@/lib/result';

export const STATS_ERRORS = {
  readFailed: {
    code: 'SP-STATS-001',
    meaning: 'Could not read workout statistics from the local database',
  },
} as const satisfies Record<string, AppError>;
