/**
 * Remembers the `Retry-After` header of the last failed answer, since
 * supabase-js does not expose response headers (#235). Wrap the client's
 * fetch with it; sync takes the value right after a failed request.
 */
export interface RetryAfterTracker {
  fetch: typeof fetch;
  /** The last `Retry-After` seen on a failed answer, then forgets it. */
  take(): string | null;
}

export function trackRetryAfter(base: typeof fetch): RetryAfterTracker {
  let last: string | null = null;
  return {
    fetch: async (input, init) => {
      const response = await base(input, init);
      // Only answers that mean «come back later» carry a pause worth keeping.
      if (response.status === 408 || response.status === 429 || response.status === 503) {
        const header = response.headers.get('retry-after');
        if (header) last = header;
      }
      return response;
    },
    take() {
      const value = last;
      last = null;
      return value;
    },
  };
}
