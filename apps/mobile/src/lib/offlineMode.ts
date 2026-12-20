import type { Session } from '@supabase/supabase-js';

/**
 * Offline mode (build flag `EXPO_PUBLIC_OFFLINE_MODE=1`): the app never signs in
 * and never talks to Supabase. Everything is stored on the phone in SQLite under
 * one fixed local user. Used for the APK until there is a hosted Supabase (#96);
 * then a build sets the Supabase URL and key instead and leaves this flag out.
 */
export function isOfflineMode(flag: string | undefined): boolean {
  return flag === '1';
}

export const OFFLINE_MODE = isOfflineMode(process.env.EXPO_PUBLIC_OFFLINE_MODE);

/** The one local user in offline mode. Fixed, so data stays put across app starts and updates. */
export const OFFLINE_USER_ID = '00000000-0000-4000-8000-000000000001';

/** A stand-in session with no email and no tokens; nothing sends it anywhere. */
export const OFFLINE_SESSION = {
  access_token: '',
  refresh_token: '',
  expires_in: 0,
  token_type: 'bearer',
  user: {
    id: OFFLINE_USER_ID,
    aud: 'authenticated',
    app_metadata: {},
    user_metadata: {},
    created_at: '2026-12-10T00:00:00Z',
  },
} as unknown as Session;

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

/**
 * The Supabase URL and key to use, or null when they are missing in a normal
 * build (a setup bug). Offline mode needs neither: it gets a placeholder that
 * is never called.
 */
export function resolveSupabaseConfig(input: {
  offline: boolean;
  url: string | undefined;
  anonKey: string | undefined;
}): SupabaseConfig | null {
  if (input.offline) return { url: 'http://offline.invalid', anonKey: 'offline' };
  if (!input.url || !input.anonKey) return null;
  return { url: input.url, anonKey: input.anonKey };
}

/** supabase-js's default key for the saved session: `sb-<first part of the host>-auth-token`. */
export function authStorageKey(url: string): string {
  return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
}
