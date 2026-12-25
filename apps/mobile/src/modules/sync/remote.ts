/** The Supabase implementation of the push and pull remote (chunked upserts, paged reads). */
import type { SupabaseClient } from '@supabase/supabase-js';

import { ENTITIES, remoteColumn, SYNCED_ENTITIES } from './entities';
import type { PullSource, RemoteSnapshot } from './pull';
import type { RemoteFailure, RemoteStore } from './push';

/** Rows per request, so a large Hevy import is not one huge body. */
const CHUNK = 500;
/** Ids per delete: they are part of the address, which servers refuse when it gets too long. */
const DELETE_CHUNK = 100;
/** Rows per page when pulling own history from PostgREST. */
const PAGE = 1000;

function split(entity: string): [schema: string, table: string] {
  const [schema = '', table = ''] = entity.split('.');
  return [schema, table];
}

async function fetchAll(
  client: SupabaseClient,
  schema: string,
  table: string,
  options: { eq?: [column: string, value: string]; orderBy?: string; changedAfter?: [column: string, iso: string] } = {},
): Promise<{ ok: true; rows: Record<string, unknown>[] } | { ok: false; message: string; code?: string; status: number }> {
  const { orderBy = 'id' } = options;
  const rows: Record<string, unknown>[] = [];
  // Keyset paging (after the last key seen), not offsets: a row deleted on an earlier
  // page while paging would otherwise shift the next page and skip a row (#178).
  let last: string | null = null;
  for (;;) {
    let query = client.schema(schema).from(table).select('*').order(orderBy, { ascending: true }).limit(PAGE);
    if (options.eq) query = query.eq(options.eq[0], options.eq[1]);
    if (options.changedAfter) query = query.gt(options.changedAfter[0], options.changedAfter[1]);
    if (last !== null) query = query.gt(orderBy, last);
    const { data, error, status } = await query;
    if (error) return { ok: false, message: error.message, code: error.code, status };
    const page = (data ?? []) as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < PAGE) return { ok: true, rows };
    last = String(page[page.length - 1]![orderBy]);
  }
}

/**
 * The real server: PostgREST via supabase-js. RLS decides what the user may read and write.
 * `takeRetryAfter` gives the `Retry-After` of the last failed answer (see `@/lib/retryAfter`).
 */
export function supabaseRemote(client: SupabaseClient, takeRetryAfter: () => string | null = () => null): RemoteStore & PullSource {
  /** supabase-js reports status 0 when the request never got an answer. */
  const failure = (message: string, status: number): RemoteFailure => ({
    ok: false,
    message,
    status: status > 0 ? status : null,
    retryAfter: takeRetryAfter(),
  });
  return {
    async upsert(entity, rows) {
      takeRetryAfter(); // Forget a header left by an earlier request.
      const [schema, table] = split(entity);
      for (let i = 0; i < rows.length; i += CHUNK) {
        const { error, status } = await client
          .schema(schema)
          .from(table)
          .upsert(rows.slice(i, i + CHUNK), { onConflict: 'id' });
        if (error) return failure(error.message, status);
      }
      return { ok: true };
    },
    async remove(entity, ids) {
      takeRetryAfter();
      const [schema, table] = split(entity);
      for (let i = 0; i < ids.length; i += DELETE_CHUNK) {
        const { error, status } = await client
          .schema(schema)
          .from(table)
          .delete()
          .in('id', ids.slice(i, i + DELETE_CHUNK));
        if (error) return failure(error.message, status);
      }
      return { ok: true };
    },
    async publishCompletedWorkouts(workoutIds) {
      takeRetryAfter();
      for (let i = 0; i < workoutIds.length; i += CHUNK) {
        const { error, status } = await client
          .schema('workouts')
          .rpc('publish_workouts_completed', { p_workout_ids: workoutIds.slice(i, i + CHUNK) });
        // Before the #37 migration is deployed, PostgREST returns PGRST202 (404).
        // Pending publishes stay queued; push neither pauses nor reports a failure for it.
        if (error && error.code === 'PGRST202') return { ...failure(error.message, 404), notDeployed: true };
        if (error) return failure(error.message, status);
      }
      return { ok: true };
    },
    async refreshSession() {
      takeRetryAfter();
      const { error } = await client.auth.refreshSession();
      if (!error) return { ok: true };
      // Another refresh or sign-out changed the session meanwhile: not a refusal, try again next round.
      if (error.name === 'AuthRefreshDiscardedError') return { ok: false, message: error.message, status: null };
      const retryAfter = takeRetryAfter();
      const status = typeof error.status === 'number' && error.status > 0 ? error.status : null;
      // Only a 4xx answer means the server refused the session: sign out on this phone, so the app
      // shows sign-in. Queued changes stay and are sent after the user signs in again.
      // A network error, 408, 429 or 5xx (an auth outage or rate limit) keeps the session.
      const refused = status !== null && status >= 400 && status < 500 && status !== 408 && status !== 429;
      if (refused) await client.auth.signOut({ scope: 'local' });
      return { ok: false, message: error.message, status, retryAfter };
    },
    async fetchOwnData(userId, since = null) {
      takeRetryAfter();
      const fetchSnapshot = (after: string | null) => {
        const changed = (column = 'server_updated_at') => (after ? { changedAfter: [column, after] as [string, string] } : {});
        return Promise.all([
          ...SYNCED_ENTITIES.map((entity) => {
            const def = ENTITIES[entity];
            const [schema, table] = split(entity);
            const ownerColumn = def.ownerField ? remoteColumn(entity, def.ownerField) : null;
            return fetchAll(client, schema, table, {
              ...(ownerColumn ? { eq: [ownerColumn, userId] as [string, string] } : {}),
              ...changed(),
            });
          }),
          fetchAll(client, 'workouts', 'tombstones', { eq: ['user_id', userId], orderBy: 'entity_id', ...changed('deleted_at') }),
        ]);
      };
      let results = await fetchSnapshot(since);
      // Until the server_updated_at migration (#178) is deployed, the column is missing: pull everything.
      if (since && results.some((r) => !r.ok && r.code === '42703')) results = await fetchSnapshot(null);
      const data: RemoteSnapshot = {
        exercises: [],
        routines: [],
        routineExercises: [],
        workouts: [],
        workoutExercises: [],
        sets: [],
        bodyMeasurements: [],
        tombstones: [],
      };
      for (let i = 0; i < SYNCED_ENTITIES.length; i++) {
        const result = results[i]!;
        const entity = SYNCED_ENTITIES[i]!;
        // Until the body_measurements migration is deployed the table is missing:
        // keep pulling the rest so sync does not break during rollout.
        const tableMissing =
          entity === 'workouts.body_measurements' &&
          !result.ok &&
          (result.code === 'PGRST205' || result.code === '42P01');
        if (!result.ok && !tableMissing) return failure(result.message, result.status);
        // Everyone may read template routines' exercises; pull keeps only those of own routines.
        data[ENTITIES[entity].snapshotKey] = result.ok ? result.rows : [];
      }
      const tRes = results[SYNCED_ENTITIES.length]!;
      // Until the tombstones migration is deployed the table is missing: nothing is
      // deleted then, which is safe, so the rest of the pull still goes through.
      const tombstoneTableMissing = !tRes.ok && (tRes.code === 'PGRST205' || tRes.code === '42P01');
      if (!tRes.ok && !tombstoneTableMissing) return failure(tRes.message, tRes.status);
      data.tombstones = tRes.ok ? tRes.rows : [];
      return { ok: true, data };
    },
  };
}
