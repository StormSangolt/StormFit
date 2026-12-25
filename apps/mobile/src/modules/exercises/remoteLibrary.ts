/**
 * Fetches the exercise library from the server (#365). The public APK ships only the starter list, since Hevy's
 * list may not be in a file anyone can download. The server shows it to signed-in users.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { appMeta } from '@/db/schema';
import { log } from '@/lib/log';
import { fail, ok, type Result } from '@/lib/result';

import { BUNDLED_EXERCISES } from './bundledExercises';
import { EXERCISES_ERRORS } from './errors';
import { type HevyExerciseTemplate, type NewLibraryExercise, saveLibraryMeta, toLibraryExercise, upsertLibrary } from './library';
import { STARTER_PREFIX } from './starterReplacements';

const FETCHED_KEY = 'exercise_library_fetched_at';
/** New and corrected exercises reach the phone within this time. */
const REFRESH_MS = 7 * 24 * 60 * 60_000;
/** PostgREST returns at most this many rows. */
const PAGE = 1000;

interface RemoteExercise {
  id: string;
  hevy_template_id: string | null;
  name: string;
  type: string;
  primary_muscles: string[];
  secondary_muscles: string[];
  equipment: string | null;
}

interface Options {
  /** Ask the server even if the library was fetched lately. */
  force?: boolean;
  now?: () => number;
  bundled?: readonly HevyExerciseTemplate[];
}

/** The server row in the shape of the bundled list, so both follow the same rules for type and equipment. */
function toRow(e: RemoteExercise): NewLibraryExercise | null {
  if (!e.hevy_template_id) return null;
  const row = toLibraryExercise({
    uuid: e.id,
    id: e.hevy_template_id,
    title: e.name,
    type: e.type,
    primary_muscle_group: null,
    secondary_muscle_groups: e.secondary_muscles,
    equipment: e.equipment,
  });
  return row && { ...row, primaryMuscles: e.primary_muscles };
}

/**
 * Does nothing when the app has the full list built in, or fetched it less than a week ago
 * (unless `force`). Only adds and
 * updates; a failure leaves the library as it is, and the next sync tries again.
 */
export async function refreshExerciseLibrary(
  db: AppDb,
  client: SupabaseClient,
  { force = false, now = Date.now, bundled = BUNDLED_EXERCISES }: Options = {},
): Promise<Result<{ fetched: number }>> {
  if (!bundled.every((e) => e.id.startsWith(STARTER_PREFIX))) return ok({ fetched: 0 });
  const last = db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, FETCHED_KEY)).get()?.value;
  const age = last === undefined ? Infinity : now() - Number(last);
  // A clock that was set back gives a negative age: fetch then too.
  if (!force && age >= 0 && age < REFRESH_MS) return ok({ fetched: 0 });

  const failed = (details: Record<string, unknown>) => {
    const error = EXERCISES_ERRORS.libraryFetchFailed;
    log.warn(error.meaning, { code: error.code, flow: 'exercises', operation: 'fetchLibrary', ...details });
    return fail(error);
  };
  try {
    const rows: NewLibraryExercise[] = [];
    let after: string | null = null;
    for (;;) {
      let query = client
        .schema('workouts')
        .from('exercises')
        .select('id, hevy_template_id, name, type, primary_muscles, secondary_muscles, equipment')
        .eq('is_custom', false)
        .order('id', { ascending: true })
        .limit(PAGE);
      if (after !== null) query = query.gt('id', after);
      const { data, error, status } = await query;
      // supabase-js reports status 0 when the request never got an answer.
      if (error) return failed({ status: status || null, offline: status === 0 ? true : undefined });
      const page = (data ?? []) as RemoteExercise[];
      rows.push(...page.map(toRow).filter((row) => row !== null));
      if (page.length < PAGE) break;
      after = page[page.length - 1]!.id;
    }
    // An empty answer is not a library: ask again next time.
    if (rows.length === 0) return failed({ status: null });
    db.transaction((tx) => {
      upsertLibrary(tx, rows);
      saveLibraryMeta(tx, FETCHED_KEY, String(now()));
    });
    return ok({ fetched: rows.length });
  } catch (error) {
    return failed({ error });
  }
}
