import type { SupabaseClient } from '@supabase/supabase-js';

import { supabaseRemote } from '@/modules/sync';

const USER = '00000000-0000-4000-8000-000000000001';

type Filter = [op: 'eq' | 'gt', column: string, value: string];

/**
 * A PostgREST stand-in for one table of `sets` rows (ids 1…n); other tables are empty.
 * Applies `gt`/`eq` filters and `limit`; `missingColumn` answers a filter on it with 42703.
 */
function stubClient(setIds: string[], options: { missingColumn?: string; onPage?: () => void } = {}) {
  const requests: Filter[][] = [];
  const query = (table: string) => {
    const filters: Filter[] = [];
    let limit = Infinity;
    const chain = {
      select: () => chain,
      order: () => chain,
      limit: (n: number) => ((limit = n), chain),
      eq: (column: string, value: string) => (filters.push(['eq', column, value]), chain),
      gt: (column: string, value: string) => (filters.push(['gt', column, value]), chain),
      then: (resolve: (value: unknown) => unknown) => {
        if (table === 'sets') requests.push([...filters]);
        if (options.missingColumn && filters.some((f) => f[1] === options.missingColumn)) {
          return Promise.resolve({ data: null, error: { code: '42703', message: 'column does not exist' }, status: 400 }).then(resolve);
        }
        const rows = table === 'sets' ? setIds.filter((id) => filters.every((f) => f[0] !== 'gt' || f[1] !== 'id' || id > f[2])) : [];
        const page = rows.slice(0, limit).map((id) => ({ id }));
        if (table === 'sets') options.onPage?.();
        return Promise.resolve({ data: page, error: null, status: 200 }).then(resolve);
      },
    };
    return chain;
  };
  return { client: { schema: () => ({ from: query }) } as unknown as SupabaseClient, requests };
}

const ids = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1).padStart(6, '0'));

describe('#178 supabaseRemote incremental fetch', () => {
  test('Given a row is deleted on an earlier page while paging, when pull fetches, then no later row is skipped', async () => {
    const all = ids(2500);
    const live = [...all];
    let pages = 0;
    // After the first page, a row on it is deleted on the server.
    const stub = stubClient(live, { onPage: () => void (++pages === 1 && live.splice(10, 1)) });
    const result = await supabaseRemote(stub.client).fetchOwnData(USER);
    if (!result.ok) throw new Error(result.message);
    const got = new Set(result.data.sets.map((r) => String(r.id)));
    expect(all.slice(11).every((id) => got.has(id))).toBe(true);
  });

  test('Given a time to pull from, then only rows changed after it are asked for', async () => {
    const stub = stubClient(ids(3));
    await supabaseRemote(stub.client).fetchOwnData(USER, '2026-12-10T17:00:00.000Z');
    expect(stub.requests[0]).toContainEqual(['gt', 'server_updated_at', '2026-12-10T17:00:00.000Z']);
  });

  test('Given the server has no server_updated_at yet, when pull asks for changes, then it fetches everything', async () => {
    const stub = stubClient(ids(3), { missingColumn: 'server_updated_at' });
    const result = await supabaseRemote(stub.client).fetchOwnData(USER, '2026-12-10T17:00:00.000Z');
    expect(result.ok && result.data.sets).toHaveLength(3);
  });
});
