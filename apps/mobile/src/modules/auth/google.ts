/**
 * «Fortsett med Google» (#3): opens Google in the system's sign-in browser and comes back with a one-time code.
 *
 * PKCE is done here and not by supabase-js: without WebCrypto in React Native it falls back to `Math.random` and a
 * plain challenge. With PKCE, another app that catches the return address cannot use the code.
 */
import { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync, getRandomBytes } from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { SUPABASE_CONFIG, supabase } from '@/lib/supabase';

import { type AuthResult, authFailure } from './actions';

/**
 * Where Supabase sends the user back. It has the same scheme and (empty) host as `site_url`, so it needs no entry in
 * the redirect allow-list. The path is the sign-in route, which is also where the router goes if it sees the link.
 */
export const GOOGLE_REDIRECT_URL = 'stormfit:///sign-in';

/** Android can report the browser as closed just before the link with the code arrives. */
export const LATE_REDIRECT_WAIT_MS = 1000;

const EXCHANGE_TIMEOUT_MS = 15_000;

export interface GoogleSignInDeps {
  config: { url: string; anonKey: string };
  fetch: typeof fetch;
  /** Opens the sign-in browser and resolves with the return address, or null when the user closes it. */
  openBrowser: (url: string, redirectUrl: string) => Promise<string | null>;
  newVerifier: () => string;
  challengeFor: (verifier: string) => Promise<string>;
  setSession: (tokens: { access_token: string; refresh_token: string }) => Promise<{ error: AuthError | null }>;
}

type AuthError = { code?: string; name?: string; status?: number };

/** Reads the parameters from both the query and the fragment; Supabase uses either for errors. */
export function redirectParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  for (const part of url.split(/[?#]/).slice(1)) {
    new URLSearchParams(part).forEach((value, key) => {
      params[key] = value;
    });
  }
  return params;
}

/** Like the other auth actions, but closing the browser or saying no to Google is `ok`: there is nothing to tell. */
export async function signInWithGoogle(deps: GoogleSignInDeps = defaultDeps): Promise<AuthResult> {
  const done: AuthResult = { ok: true, needsCode: false };
  try {
    const verifier = deps.newVerifier();
    const query = new URLSearchParams({
      provider: 'google',
      redirect_to: GOOGLE_REDIRECT_URL,
      code_challenge: await deps.challengeFor(verifier),
      code_challenge_method: 's256',
      // Google otherwise picks the last account by itself, also after «Logg ut».
      prompt: 'select_account',
    });
    const answer = await deps.openBrowser(`${deps.config.url}/auth/v1/authorize?${query.toString()}`, GOOGLE_REDIRECT_URL);
    if (answer === null) return done;

    const params = redirectParams(answer);
    if (!params.code) {
      if (params.error === 'access_denied' && !params.error_code) return done;
      return authFailure({ code: params.error_code ?? params.error }, 'googleRedirect');
    }
    const tokens = await exchangeCode(deps, params.code, verifier);
    if (!tokens.ok) return authFailure(tokens.error, 'googleExchange');
    // The auth listener in AuthProvider takes it from here, like after any other sign-in.
    const { error } = await deps.setSession(tokens.value);
    return error ? authFailure(error, 'googleSetSession') : done;
  } catch (error) {
    return authFailure({ name: error instanceof Error ? error.name : undefined }, 'googleSignIn');
  }
}

type Tokens = { access_token: string; refresh_token: string };

async function exchangeCode(
  deps: GoogleSignInDeps,
  code: string,
  verifier: string,
): Promise<{ ok: true; value: Tokens } | { ok: false; error: AuthError }> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), EXCHANGE_TIMEOUT_MS);
  try {
    const response = await deps.fetch(`${deps.config.url}/auth/v1/token?grant_type=pkce`, {
      method: 'POST',
      headers: { apikey: deps.config.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      signal: abort.signal,
    });
    const body = (await response.json().catch(() => ({}))) as Partial<Tokens> & { error_code?: string };
    if (response.ok && body.access_token && body.refresh_token) {
      return { ok: true, value: { access_token: body.access_token, refresh_token: body.refresh_token } };
    }
    return { ok: false, error: { code: body.error_code, status: response.status } };
  } catch {
    // Same name as supabase-js gives when there is no answer, so the user gets the message about the network.
    return { ok: false, error: { name: 'AuthRetryableFetchError', status: 0 } };
  } finally {
    clearTimeout(timer);
  }
}

/** Standard base64 to the URL-safe form without padding that PKCE wants. */
export function toBase64Url(base64: string): string {
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function openSignInBrowser(url: string, redirectUrl: string): Promise<string | null> {
  let late: (url: string) => void = () => {};
  const redirected = new Promise<string>((resolve) => (late = resolve));
  const listener = Linking.addEventListener('url', (event) => {
    if (event.url.startsWith(redirectUrl)) late(event.url);
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await WebBrowser.openAuthSessionAsync(url, redirectUrl);
    if (result.type === 'success') return result.url;
    const waited = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), LATE_REDIRECT_WAIT_MS);
    });
    return await Promise.race([redirected, waited]);
  } finally {
    clearTimeout(timer);
    listener.remove();
  }
}

const defaultDeps: GoogleSignInDeps = {
  config: SUPABASE_CONFIG,
  fetch: (input, init) => fetch(input, init),
  openBrowser: openSignInBrowser,
  // 32 random bytes as hex: 64 characters, within PKCE's 43–128.
  newVerifier: () => Array.from(getRandomBytes(32), (byte) => byte.toString(16).padStart(2, '0')).join(''),
  challengeFor: async (verifier) =>
    toBase64Url(await digestStringAsync(CryptoDigestAlgorithm.SHA256, verifier, { encoding: CryptoEncoding.BASE64 })),
  setSession: (tokens) => supabase.auth.setSession(tokens),
};
