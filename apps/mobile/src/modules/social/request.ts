/** One request to the social schema: a time limit, and expected failures as return values. */
import { log } from '@/lib/log';
import { type AppError, fail, ok, type Result } from '@/lib/result';

import { SOCIAL_ERRORS } from './errors';

/** Without network supabase-js can spend ~30 s renewing the session first; the user gets an answer sooner. */
export const REQUEST_TIMEOUT_MS = 10_000;

interface Answer {
  data: unknown;
  error: { code?: string } | null;
  status: number;
}

/** `refused` is the error when the server answered, but not with what was asked for. */
export async function request(
  query: PromiseLike<Answer>,
  operation: string,
  refused: AppError,
  timeoutMs: number,
): Promise<Result<unknown>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  // A rejected request never got an answer either.
  const answer = await Promise.race([Promise.resolve(query).catch(() => null), timeout]);
  clearTimeout(timer);
  // supabase-js reports status 0 when the request never got an answer.
  if (!answer || (answer.error && answer.status === 0)) return fail(SOCIAL_ERRORS.network);
  if (answer.error) {
    log.warn(refused.meaning, { code: refused.code, flow: 'social', operation, status: answer.status });
    return fail(refused);
  }
  return ok(answer.data);
}
