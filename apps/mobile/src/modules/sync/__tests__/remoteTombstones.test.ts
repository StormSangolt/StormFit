import type { SupabaseClient } from '@supabase/supabase-js';

import { supabaseRemote } from '@/modules/sync';

const USER = '00000000-0000-4000-8000-000000000001';

/** A minimal PostgREST stand-in: every table answers with no rows, `tombstones` with `tombstoneError`. */
function stubClient(tombstoneError: { code: string; message: string } | null): SupabaseClient {
  const query = (table: string) => {
    const result = table === 'tombstones' && tombstoneError ? { data: null, error: tombstoneError } : { data: [], error: null };
    const chain = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      gt: () => chain,
      eq: () => chain,
      then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
    };
    return chain;
  };
  return { schema: () => ({ from: query }) } as unknown as SupabaseClient;
}

describe('#173 pull before the tombstones migration is deployed', () => {
  test('Given the server has no tombstones table yet, when pull fetches own data, then it succeeds with no tombstones', async () => {
    for (const code of ['PGRST205', '42P01']) {
      const result = await supabaseRemote(stubClient({ code, message: 'relation does not exist' })).fetchOwnData(USER);
      expect(result).toEqual({
        ok: true,
        data: { exercises: [], routines: [], routineExercises: [], workouts: [], workoutExercises: [], sets: [], bodyMeasurements: [], tombstones: [] },
      });
    }
  });

  test('Given reading tombstones fails for another reason, when pull fetches own data, then the pull fails', async () => {
    const result = await supabaseRemote(stubClient({ code: '42501', message: 'permission denied' })).fetchOwnData(USER);
    expect(result).toMatchObject({ ok: false, message: 'permission denied' });
  });
});
