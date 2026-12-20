import type { Session } from '@supabase/supabase-js';
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { OFFLINE_MODE, OFFLINE_SESSION } from '@/lib/offlineMode';
import { AUTH_STORAGE_KEY, supabase } from '@/lib/supabase';

import { devAutoSignInFromEnv } from './devAutoSignIn';
import {
  loadStartupSession,
  parseStoredSession,
  sessionAfterAuthEvent,
  STARTUP_REFRESH_WAIT_MS,
  STARTUP_TIMEOUT_MS,
} from './startup';

const readSavedSession = () => parseStoredSession(localStorage.getItem(AUTH_STORAGE_KEY));

interface AuthState {
  session: Session | null;
  /** True until the persisted session has been read from local storage. */
  isLoading: boolean;
  /** Set when reading the session at startup failed; show it with `retry`. */
  errorCode: string | null;
  retry: () => void;
  /** Offline mode: a fixed local user, no sign-in and no sign-out. */
  offline: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(OFFLINE_MODE ? OFFLINE_SESSION : null);
  const [isLoading, setIsLoading] = useState(!OFFLINE_MODE);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (OFFLINE_MODE) return;
    let current = true;
    // A saved session is enough to start offline, also when it has expired (see startup.ts).
    void loadStartupSession({
      getSession: () => supabase.auth.getSession(),
      readStoredSession: () => Promise.resolve(readSavedSession()),
      signInWithPassword: (credentials) => supabase.auth.signInWithPassword(credentials),
      devCredentials: devAutoSignInFromEnv(),
      timeoutMs: STARTUP_TIMEOUT_MS,
      refreshWaitMs: STARTUP_REFRESH_WAIT_MS,
    }).then((result) => {
      if (!current) return;
      if (result.ok) setSession(result.value);
      setErrorCode(result.ok ? null : result.code);
      setIsLoading(false);
    });
    return () => {
      current = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (OFFLINE_MODE) return;
    const { data } = supabase.auth.onAuthStateChange((event, next) =>
      setSession(sessionAfterAuthEvent(event, next, next ? null : readSavedSession())),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  const retry = useCallback(() => {
    setErrorCode(null);
    setIsLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  const value = useMemo(
    () => ({ session, isLoading, errorCode, retry, offline: OFFLINE_MODE }),
    [session, isLoading, errorCode, retry],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
