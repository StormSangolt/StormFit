import type { AppError } from '@/lib/result';

export const HEVY_IMPORT_ERRORS = {
  notHevyCsv: { code: 'SP-IMPORT-001', meaning: 'The file is not a Hevy workout or measurements CSV (required columns are missing)' },
  readFailed: { code: 'SP-IMPORT-002', meaning: 'The chosen file could not be read' },
  importFailed: { code: 'SP-IMPORT-003', meaning: 'Writing the imported data to the local database failed unexpectedly' },
  previewFailed: { code: 'SP-IMPORT-004', meaning: 'Reading the file or the local database for the import preview failed unexpectedly' },
  highlightsFailed: { code: 'SP-IMPORT-005', meaning: 'Reading the highlights after an import failed unexpectedly' },
} as const satisfies Record<string, AppError>;
