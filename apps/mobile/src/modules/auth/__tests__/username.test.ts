import { createClient } from '@supabase/supabase-js';

import { type LogEntry, setLogSink } from '@/lib/log';

import { AUTH_ERRORS } from '../errors';
import { chooseUsername, loadUsername } from '../username';

const USER = '00000000-0000-4000-8000-000000000001';

/** A real client with a fake network that gives the answers in order. */
function clientWith(...answers: { status: number; body: unknown }[]) {
  const calls: { method: string; url: URL; body: unknown }[] = [];
  const client = createClient('http://localhost', 'anon', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: async (input, init) => {
        calls.push({
          method: init?.method ?? 'GET',
          url: new URL(String(input)),
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        const answer = answers.shift();
        if (!answer) throw new TypeError('Network request failed');
        return new Response(JSON.stringify(answer.body), {
          status: answer.status,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    },
  });
  return { client, calls };
}

describe('#255 an existing user chooses a username', () => {
  it('Given a free name, when saving, then only the own profile without a name is changed', async () => {
    const { client, calls } = clientWith({ status: 200, body: [{ username: 'storm' }] });
    await expect(chooseUsername(client, USER, ' Storm ')).resolves.toEqual({ ok: true, value: 'storm' });
    expect(calls[0]?.method).toBe('PATCH');
    expect(calls[0]?.body).toEqual({ username: 'storm' });
    expect(calls[0]?.url.searchParams.get('id')).toBe(`eq.${USER}`);
    expect(calls[0]?.url.searchParams.get('username')).toBe('is.null');
  });

  it('Given a taken name, when saving, then the result says so', async () => {
    const { client } = clientWith({ status: 409, body: { code: '23505', message: 'duplicate key' } });
    await expect(chooseUsername(client, USER, 'storm')).resolves.toEqual({ ok: false, code: AUTH_ERRORS.usernameTaken.code });
  });

  it('Given a name was chosen on another phone, when saving, then that name is kept and returned', async () => {
    const { client } = clientWith({ status: 200, body: [] }, { status: 200, body: [{ username: 'first' }] });
    await expect(chooseUsername(client, USER, 'second')).resolves.toEqual({ ok: true, value: 'first' });
  });

  it('Given an invalid name, when saving, then the server is not asked', async () => {
    const { client, calls } = clientWith();
    await expect(chooseUsername(client, USER, 'a b')).resolves.toEqual({ ok: false, code: AUTH_ERRORS.usernameInvalid.code });
    expect(calls).toHaveLength(0);
  });

  it('Given no network, when saving, then the result says so', async () => {
    const { client } = clientWith();
    await expect(chooseUsername(client, USER, 'storm')).resolves.toEqual({ ok: false, code: AUTH_ERRORS.usernameNetwork.code });
  });

  it('Given the server fails, when reading, then it is logged with a code and without the name', async () => {
    const logged: LogEntry[] = [];
    const restore = setLogSink((e) => logged.push(e));
    const { client } = clientWith({ status: 400, body: { code: 'XX000', message: 'boom' } });
    await expect(loadUsername(client, USER)).resolves.toEqual({ ok: false, code: AUTH_ERRORS.usernameFailed.code });
    restore();
    expect(logged.map((e) => e.code)).toEqual([AUTH_ERRORS.usernameFailed.code]);
  });
});
