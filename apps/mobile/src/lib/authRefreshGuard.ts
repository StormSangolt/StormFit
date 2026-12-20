/**
 * Wraps fetch so a token renewal that did not reach Supabase Auth counts as
 * «no network» (#245). supabase-js removes the saved session on any renewal
 * error it does not see as a network error, also a captive portal's HTML page
 * (gym Wi-Fi) or a 408/429. Offline-first, that must not sign the user out:
 * those answers become a thrown network error, which supabase-js retries and
 * keeps the session for. A real Auth answer (JSON, e.g. a revoked token) passes.
 */
export function guardTokenRefresh(base: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await base(input, init);
    if (!isTokenRefresh(input)) return response;
    const json = (response.headers.get('content-type') ?? '').includes('json');
    if (!json || response.status === 408 || response.status === 429) {
      void response.body?.cancel().catch(() => {});
      throw new TypeError(`Network request failed (token renewal answered ${response.status} without Auth JSON)`);
    }
    return response;
  };
}

function isTokenRefresh(input: unknown): boolean {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : ((input as { url?: string }).url ?? '');
  return url.includes('/auth/v1/token') && url.includes('grant_type=refresh_token');
}
