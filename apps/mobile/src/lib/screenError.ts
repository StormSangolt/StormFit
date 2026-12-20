import { codeOf } from './result';
import { log } from './log';

/** Logs an error that reached a screen's error boundary, and returns the code to show. */
export function reportScreenError(error: unknown): string {
  const code = codeOf(error);
  log.error('A screen crashed while rendering', { code, error, flow: 'screen', operation: 'render' });
  return code;
}
