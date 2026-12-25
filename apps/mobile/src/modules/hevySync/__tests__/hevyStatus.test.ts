import { type LogEntry, setLogSink } from '@/lib/log';
import { HEVY_SYNC_ERRORS, loadHevyStatus, retryHevySync } from '@/modules/hevySync';

// hevyStatus.ts imports the real client, which needs env vars.
jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const answering = (answer: { data?: unknown; error?: { message: string } | null; status: number }) =>
  ({ rpc: jest.fn(async () => ({ data: null, error: null, ...answer })) }) as unknown as Parameters<typeof loadHevyStatus>[0] & {
    rpc: jest.Mock;
  };

describe('#22 which workouts are not in Hevy', () => {
  test('Given an answer from the server, then unknown reasons are kept as «unexpected» and broken rows are left out', async () => {
    const problems = [
      { workoutId: 'a', state: 'failed', error: 'key_rejected' },
      { workoutId: 'b', state: 'waiting', error: 'from a newer server' },
      { state: 'failed' },
      null,
    ];
    expect(await loadHevyStatus(answering({ data: { sent: 2, problems }, status: 200 }))).toEqual({
      ok: true,
      value: {
        sent: 2,
        problems: [
          { workoutId: 'a', state: 'failed', error: 'key_rejected' },
          { workoutId: 'b', state: 'waiting', error: 'unexpected' },
        ],
      },
    });
  });

  test('Given no network or a failing server, then the result has a code and the message is not logged', async () => {
    const logged: LogEntry[] = [];
    const restore = setLogSink((entry) => logged.push(entry));
    const error = { message: 'private detail' };
    expect(await loadHevyStatus(answering({ error, status: 0 }))).toEqual({ ok: false, code: HEVY_SYNC_ERRORS.offline.code });
    expect(await retryHevySync(answering({ error, status: 500 }))).toEqual({ ok: false, code: HEVY_SYNC_ERRORS.requestFailed.code });
    restore();
    expect(logged).toHaveLength(2);
    expect(JSON.stringify(logged)).not.toContain('private detail');
  });

  test('Given «Send på nytt», then the server is asked to try again', async () => {
    const client = answering({ data: 1, status: 200 });
    expect((await retryHevySync(client)).ok).toBe(true);
    expect(client.rpc).toHaveBeenCalledWith('retry_hevy_sync');
  });
});
