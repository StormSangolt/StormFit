import { authStorageKey, isOfflineMode, OFFLINE_SESSION, OFFLINE_USER_ID, resolveSupabaseConfig } from '@/lib/offlineMode';

describe('offline mode build flag (#142)', () => {
  test('given EXPO_PUBLIC_OFFLINE_MODE is exactly "1", offline mode is on; anything else leaves it off', () => {
    expect(isOfflineMode('1')).toBe(true);
    expect(isOfflineMode(undefined)).toBe(false);
    expect(isOfflineMode('0')).toBe(false);
    expect(isOfflineMode('true')).toBe(false);
  });

  test('given offline mode without Supabase env, the app still gets a client config and starts', () => {
    expect(resolveSupabaseConfig({ offline: true, url: undefined, anonKey: undefined })).not.toBeNull();
  });

  test('given a normal build without Supabase env, there is no config (setup error)', () => {
    expect(resolveSupabaseConfig({ offline: false, url: undefined, anonKey: 'key' })).toBeNull();
    expect(resolveSupabaseConfig({ offline: false, url: 'https://x.supabase.co', anonKey: undefined })).toBeNull();
  });

  test('given a normal build with Supabase env, the configured URL and key are used', () => {
    expect(resolveSupabaseConfig({ offline: false, url: 'https://x.supabase.co', anonKey: 'key' })).toEqual({
      url: 'https://x.supabase.co',
      anonKey: 'key',
    });
  });

  test('the offline session is the fixed local user, with no email and no tokens', () => {
    expect(OFFLINE_SESSION.user.id).toBe(OFFLINE_USER_ID);
    expect(OFFLINE_SESSION.user.email).toBeUndefined();
    expect(OFFLINE_SESSION.access_token).toBe('');
  });
});

describe('saved session key (#245)', () => {
  test('given the cloud URL, the key is the one supabase-js already saves the session under, so nobody is signed out', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createClient } = require('@supabase/supabase-js') as typeof import('@supabase/supabase-js');
    const url = 'https://example.supabase.co';
    const client = createClient(url, 'key', { auth: { persistSession: false, autoRefreshToken: false } });
    expect(authStorageKey(url)).toBe((client.auth as unknown as { storageKey: string }).storageKey);
    expect(authStorageKey(url)).toBe('sb-example-auth-token');
  });
});
