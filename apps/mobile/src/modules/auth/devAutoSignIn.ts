/**
 * Dev-only auto sign-in with the seeded test user (see supabase/seed.sql).
 *
 * Returns credentials only when ALL of these hold:
 * - the app is a development build (`__DEV__`),
 * - `EXPO_PUBLIC_DEV_AUTO_SIGN_IN` is exactly "1",
 * - the Supabase URL is plain http on a local or private-network host,
 * - an email and password are configured.
 *
 * Production builds have `__DEV__ === false` and talk to an https URL, so two
 * independent guards keep this off there.
 */

export interface DevAutoSignInInput {
  isDev: boolean;
  enabled: string | undefined;
  supabaseUrl: string | undefined;
  email: string | undefined;
  password: string | undefined;
}

export interface DevCredentials {
  email: string;
  password: string;
}

export function devAutoSignInCredentials(input: DevAutoSignInInput): DevCredentials | null {
  if (!input.isDev || input.enabled !== '1') return null;
  if (!input.supabaseUrl || !isLocalHttpUrl(input.supabaseUrl)) return null;
  if (!input.email || !input.password) return null;
  return { email: input.email, password: input.password };
}

export function isLocalHttpUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:') return false;

  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1') return true;

  const octets = host.split('.');
  if (octets.length !== 4 || !octets.every((o) => /^\d{1,3}$/.test(o))) return false;
  const [a, b] = octets.map(Number) as [number, number, number, number];
  return (
    a === 127 || // loopback
    a === 10 || // private (also the Android emulator's 10.0.2.2)
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31)
  );
}

/** Reads the real build flags and env. Kept separate so the rule above stays pure. */
export function devAutoSignInFromEnv(): DevCredentials | null {
  return devAutoSignInCredentials({
    isDev: __DEV__,
    enabled: process.env.EXPO_PUBLIC_DEV_AUTO_SIGN_IN,
    supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
    email: process.env.EXPO_PUBLIC_DEV_USER_EMAIL,
    password: process.env.EXPO_PUBLIC_DEV_USER_PASSWORD,
  });
}
