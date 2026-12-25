import 'expo-sqlite/localStorage/install';

import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { authStorageKey, OFFLINE_MODE, resolveSupabaseConfig } from './offlineMode';
import { guardTokenRefresh } from './authRefreshGuard';
import { trackRetryAfter } from './retryAfter';

const config = resolveSupabaseConfig({
  offline: OFFLINE_MODE,
  url: process.env.EXPO_PUBLIC_SUPABASE_URL,
  anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
});

if (!config) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY. Copy apps/mobile/.env.example to .env.local.',
  );
}

/** The address and the public key, for the one auth call the client cannot do itself (`auth/google.ts`). */
export const SUPABASE_CONFIG = config;

/**
 * Where Supabase saves the session on the phone. Same value as supabase-js's
 * default (`sb-<project ref>-auth-token`), written out so startup can read the
 * saved session without the network. Changing it signs everyone out.
 */
export const AUTH_STORAGE_KEY = authStorageKey(config.url);

/** `Retry-After` of failed answers, for sync's pause while the server is failing. */
export const supabaseRetryAfter = trackRetryAfter(guardTokenRefresh((input, init) => fetch(input, init)));

/**
 * Only the anon/publishable key lives in the app. All access control is RLS.
 * The session is persisted in SQLite-backed localStorage, so a signed-in user
 * stays signed in offline.
 */
export const supabase = createClient(config.url, config.anonKey, {
  auth: {
    storage: localStorage,
    storageKey: AUTH_STORAGE_KEY,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: { fetch: supabaseRetryAfter.fetch },
});

/** A client that keeps its session in memory only, apart from the app's own sign-in (password reset). */
export const createTemporaryClient = () =>
  createClient(config.url, config.anonKey, {
    auth: { storageKey: `${AUTH_STORAGE_KEY}-temporary`, autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

// Only refresh tokens while the app is in the foreground (never in offline mode).
if (Platform.OS !== 'web' && !OFFLINE_MODE) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}
