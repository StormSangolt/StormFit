import type { SupabaseClient } from '@supabase/supabase-js';

import { supabaseRemote } from '@/modules/sync';

/** A PostgREST stand-in for deletes: records the ids of each request, and request number `failAt` (from 1) answers 503. */
function stubClient(failAt?: number) {
  const requests: string[][] = [];
  const from = () => ({
    delete: () => ({
      in: (_column: string, ids: string[]) => {
        requests.push(ids);
        return Promise.resolve(
          requests.length === failAt ? { error: { message: 'unavailable' }, status: 503 } : { error: null, status: 204 },
        );
      },
    }),
  });
  return { client: { schema: () => ({ from }) } as unknown as SupabaseClient, requests };
}

const ids = Array.from({ length: 250 }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);

describe('supabaseRemote remove', () => {
  test('Given many deleted rows, when they are sent, then each id is sent once and no request address gets too long', async () => {
    const stub = stubClient();
    expect(await supabaseRemote(stub.client).remove('workouts.sets', ids)).toEqual({ ok: true });
    expect(stub.requests.flat()).toEqual(ids);
    // The ids are part of the address; servers commonly refuse one over 8 KB.
    for (const request of stub.requests) expect(request.join(',').length).toBeLessThan(6000);
  });

  test('Given a request fails, when many rows are deleted, then the failure is returned and nothing more is sent', async () => {
    const stub = stubClient(2);
    expect(await supabaseRemote(stub.client).remove('workouts.sets', ids)).toMatchObject({ ok: false, status: 503 });
    expect(stub.requests).toHaveLength(2);
  });
});
