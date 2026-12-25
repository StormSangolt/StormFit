import type { SupabaseClient } from '@supabase/supabase-js';
import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { setLogSink } from '@/lib/log';
import { refreshExerciseLibrary, searchExercises, seedExerciseLibrary, type HevyExerciseTemplate } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';
import { TEST_EXERCISES } from '@/test/exerciseFixture';

const NOW = Date.UTC(2026, 11, 26, 12);
const DAY = 24 * 60 * 60_000;
const STARTER: HevyExerciseTemplate[] = [
  {
    uuid: '10000000-0000-4000-8000-000000000001',
    id: 'starter-001',
    title: 'Bench Press (Barbell)',
    type: 'weight_reps',
    primary_muscle_group: 'chest',
    secondary_muscle_groups: [],
    equipment: 'barbell',
  },
];

const toRemote = (e: HevyExerciseTemplate) => ({
  id: e.uuid,
  hevy_template_id: e.id,
  name: e.title,
  type: e.type,
  primary_muscles: e.primary_muscle_group ? [e.primary_muscle_group] : [],
  secondary_muscles: e.secondary_muscle_groups,
  equipment: e.equipment,
});

type Row = ReturnType<typeof toRemote>;

/** PostgREST for this one query: sorted by id, after the last id seen, at most `limit` rows. */
function server(rows: Row[], error: { message: string } | null = null, status = 200) {
  const requests: { isCustom: unknown }[] = [];
  const client = {
    schema: () => ({
      from: () => {
        let after = '';
        let limit = 0;
        const query = {
          select: () => query,
          eq: (_column: string, value: unknown) => (requests.push({ isCustom: value }), query),
          order: () => query,
          limit: (n: number) => ((limit = n), query),
          gt: (_column: string, id: string) => ((after = id), query),
          then: (resolve: (answer: unknown) => void) =>
            resolve({
              data: error ? null : [...rows].sort((a, b) => (a.id < b.id ? -1 : 1)).filter((r) => r.id > after).slice(0, limit),
              error,
              status,
            }),
        };
        return query;
      },
    }),
  };
  return { client: client as unknown as SupabaseClient, requests };
}

describe('#365 the exercise library comes from the server', () => {
  let db: AppDb;
  let restoreLog: () => void;
  const options = { bundled: STARTER, now: () => NOW };
  const count = () => db.select({ id: exercises.id }).from(exercises).all().length;

  beforeEach(async () => {
    restoreLog = setLogSink(() => {});
    db = await createTestDb();
    seedExerciseLibrary(db, STARTER);
  });
  afterEach(() => restoreLog());

  it('Given an app with only the starter list, when it syncs, then the whole library is stored on the phone', async () => {
    const { client, requests } = server([...STARTER, ...TEST_EXERCISES].map(toRemote));
    await expect(refreshExerciseLibrary(db, client, options)).resolves.toEqual({ ok: true, value: { fetched: 1 + TEST_EXERCISES.length } });
    expect(requests).toEqual([{ isCustom: false }]);
    expect(count()).toBe(1 + TEST_EXERCISES.length);
    // The row is the same as when the list is built in.
    const other = await createTestDb();
    seedExerciseLibrary(other, TEST_EXERCISES);
    for (const { uuid } of TEST_EXERCISES) {
      const row = (from: AppDb) => from.select().from(exercises).where(eq(exercises.id, uuid)).get();
      expect(row(db)).toEqual(row(other));
    }
  });

  it('Given the library is here, when I search, then the starter exercise it replaces is not listed twice', async () => {
    await refreshExerciseLibrary(db, server(TEST_EXERCISES.map(toRemote)).client, options);
    const found = searchExercises(db, { query: 'Bench Press (Barbell)' }).filter((e) => e.name === 'Bench Press (Barbell)');
    expect(found.map((e) => e.id)).toEqual([TEST_EXERCISES[0]!.uuid]);
  });

  it('Given more exercises than one answer holds, when fetching, then all of them are stored', async () => {
    const many = Array.from({ length: 1001 }, (_, i) =>
      toRemote({ ...TEST_EXERCISES[0]!, uuid: `20000000-0000-4000-8000-${String(i).padStart(12, '0')}`, id: `T${i}`, title: `Exercise ${i}` }),
    );
    await refreshExerciseLibrary(db, server(many).client, options);
    expect(count()).toBe(1002);
  });

  it('Given the library was fetched, when syncing again, then the server is asked only after a week', async () => {
    const { client, requests } = server(TEST_EXERCISES.map(toRemote));
    await refreshExerciseLibrary(db, client, options);
    await refreshExerciseLibrary(db, client, { ...options, now: () => NOW + 6 * DAY });
    expect(requests).toHaveLength(1);
    await refreshExerciseLibrary(db, client, { ...options, now: () => NOW + 7 * DAY });
    expect(requests).toHaveLength(2);
    await refreshExerciseLibrary(db, client, { ...options, now: () => NOW + 7 * DAY, force: true });
    expect(requests).toHaveLength(3);
  });

  it.each([
    ['no network', server([], { message: 'Network request failed' }, 0)],
    ['a server error', server([], { message: 'down' }, 503)],
    ['an empty answer', server([])],
  ])('Given %s, when fetching, then the starter list stays and the next sync tries again', async (_, broken) => {
    await expect(refreshExerciseLibrary(db, broken.client, options)).resolves.toEqual({ ok: false, code: 'SP-EXERCISES-004' });
    expect(count()).toBe(1);
    await refreshExerciseLibrary(db, server(TEST_EXERCISES.map(toRemote)).client, options);
    expect(count()).toBe(1 + TEST_EXERCISES.length);
  });

  it('Given an app with the full list built in, when it syncs, then nothing is fetched', async () => {
    const { client, requests } = server(TEST_EXERCISES.map(toRemote));
    await refreshExerciseLibrary(db, client, { ...options, bundled: TEST_EXERCISES });
    expect(requests).toHaveLength(0);
    expect(count()).toBe(1);
  });
});
