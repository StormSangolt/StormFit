import { createClient } from '@supabase/supabase-js';

import { type LogEntry, setLogSink } from '@/lib/log';
import { HEVY_SYNC_ERRORS, hasHevyKey, removeHevyKey, saveHevyKey } from '@/modules/hevySync';

// hevyKey.ts imports the real client, which needs env vars.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const FAKE_KEY = 'FAKE-HEVY-KEY-FOR-TESTS-0001';

/** The real supabase-js with a network that gives this answer. */
function clientAnswering(answer: () => Promise<Response>) {
  const fetchMock = jest.fn((_url: string, _init: RequestInit) => answer());
  const auth = { autoRefreshToken: false, persistSession: false };
  const client = createClient('https://example.supabase.co', 'anon', { auth, global: { fetch: fetchMock as unknown as typeof fetch } });
  return { client, fetchMock };
}
const json = (body: unknown, status = 200) => async () =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('#18 the Hevy key on the server', () => {
  let logged: LogEntry[];
  let restoreLog: () => void;
  beforeEach(() => {
    logged = [];
    restoreLog = setLogSink((entry) => logged.push(entry));
  });
  afterEach(() => restoreLog());

  test('Given a key, when it is saved, then it is sent trimmed in the body and never in the address', async () => {
    const { client, fetchMock } = clientAnswering(json(true));
    await expect(saveHevyKey(` ${FAKE_KEY}\n`, client)).resolves.toMatchObject({ ok: true });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe('https://example.supabase.co/rest/v1/rpc/save_hevy_key');
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify({ p_key: FAKE_KEY }));
  });

  test('Given the server says the text cannot be a key, then it fails as an invalid key', async () => {
    const { client } = clientAnswering(json(false));
    await expect(saveHevyKey('short', client)).resolves.toEqual({ ok: false, code: HEVY_SYNC_ERRORS.invalidKey.code });
  });

  test('Given the server fails and repeats the key in its answer, when it is logged, then the key is not in the log', async () => {
    const { client } = clientAnswering(json({ code: 'XX000', message: `bad ${FAKE_KEY}`, details: FAKE_KEY }, 400));
    await expect(saveHevyKey(FAKE_KEY, client)).resolves.toEqual({ ok: false, code: HEVY_SYNC_ERRORS.requestFailed.code });
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ code: HEVY_SYNC_ERRORS.requestFailed.code, status: 400 });
    expect(JSON.stringify(logged)).not.toContain(FAKE_KEY);
  });

  test('Given no network, then every request says there was no answer', async () => {
    const { client } = clientAnswering(() => Promise.reject(new TypeError('Network request failed')));
    const offline = { ok: false, code: HEVY_SYNC_ERRORS.offline.code };
    await expect(saveHevyKey(FAKE_KEY, client)).resolves.toEqual(offline);
    await expect(removeHevyKey(client)).resolves.toEqual(offline);
    expect(JSON.stringify(logged)).not.toContain(FAKE_KEY);
  });

  test.each([true, false])('Given the server answers %s, then that is whether a key exists', async (exists) => {
    const { client } = clientAnswering(json(exists));
    await expect(hasHevyKey(client)).resolves.toEqual({ ok: true, value: exists });
  });

  test('Given a key, when it is removed, then the request names no user', async () => {
    const { client, fetchMock } = clientAnswering(async () => new Response(null, { status: 204 }));
    await expect(removeHevyKey(client)).resolves.toMatchObject({ ok: true });
    expect(fetchMock.mock.calls[0]![1].body).toBe('{}');
  });
});
