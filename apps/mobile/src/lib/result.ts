import { log } from './log';

/**
 * Shared error base. Expected failures are return values (`Result`), not
 * exceptions; throw only for bugs. Each module defines its own codes in
 * `src/modules/<name>/errors.ts` as `SP-<MODULE>-<NNN>`. Never reuse a code.
 */

/** One error code with a one-line meaning (English, for logs and the code list). */
export interface AppError {
  code: string;
  meaning: string;
}

export type Result<T = void> = { ok: true; value: T } | { ok: false; code: string };

export function ok(): Result<void>;
export function ok<T>(value: T): Result<T>;
export function ok<T>(value?: T): Result<T | undefined> {
  return { ok: true, value };
}

export const fail = (error: AppError): { ok: false; code: string } => ({ ok: false, code: error.code });

/** An exception that carries a code, for failures that must unwind (e.g. inside a transaction). */
export class CodedError extends Error {
  readonly code: string;
  constructor(error: AppError, options?: { cause?: unknown }) {
    super(error.meaning, options);
    this.name = 'CodedError';
    this.code = error.code;
  }
}

/** App-wide codes that belong to no module. */
export const APP_ERRORS = {
  unexpected: { code: 'SP-APP-001', meaning: 'Unexpected error while showing a screen' },
  localDb: { code: 'SP-APP-002', meaning: 'The local database or exercise library failed to start' },
  nativeCrash: { code: 'SP-APP-003', meaning: 'The app crashed in native code' },
  runtime: { code: 'SP-APP-004', meaning: 'An unexpected runtime error escaped without a specific app error code' },
} as const satisfies Record<string, AppError>;

/** The code an error carries, or `fallback` for errors without one. */
export function codeOf(error: unknown, fallback: AppError = APP_ERRORS.unexpected): string {
  if (error instanceof CodedError) return error.code;
  return fallback.code;
}

/**
 * Runs `fn` and turns an unexpected exception into `fallback`, logged with
 * the same code. For calls the UI makes on a user's action (e.g. saving a
 * set), so a failure becomes a message instead of a crash.
 */
export function attempt<T>(
  fn: () => Result<T>,
  fallback: AppError,
  context: { flow?: string; operation?: string } = {},
): Result<T> {
  try {
    return fn();
  } catch (error) {
    const code = codeOf(error, fallback);
    log.error(fallback.meaning, { code, error, ...context });
    return { ok: false, code };
  }
}
