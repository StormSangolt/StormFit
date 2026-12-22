import { uuidv5 } from '@/lib/uuidv5';

/** Namespace for ids of imported Hevy data. Never change it: existing imports would no longer be recognised. */
const HEVY_IMPORT_NAMESPACE = 'a8719e20-468f-49c8-bb25-0946db130ff2';

/**
 * Ids that follow from the user and the file's own values (the start time as
 * written), not from the phone's time zone or a random generator. Importing
 * the same file again, anywhere, gives the same ids, and sync upserts them.
 */
export const importedWorkoutId = (userId: string, sourceStart: string) =>
  uuidv5(`hevy-workout:${userId}:${sourceStart}`, HEVY_IMPORT_NAMESPACE);
export const importedExerciseId = (workoutId: string, position: number) =>
  uuidv5(`${workoutId}:exercise:${position}`, HEVY_IMPORT_NAMESPACE);
export const importedSetId = (workoutId: string, exercisePosition: number, position: number) =>
  uuidv5(`${workoutId}:exercise:${exercisePosition}:set:${position}`, HEVY_IMPORT_NAMESPACE);

/** `dayKey` is the day as written in the file, YYYY-MM-DD. */
export const importedMeasurementId = (userId: string, dayKey: string) =>
  uuidv5(`hevy-measurement:${userId}:${dayKey}`, HEVY_IMPORT_NAMESPACE);

const pad = (n: number) => String(n).padStart(2, '0');

const wallClock = (y: number, m: number, d: number, h: number, min: number, s: number) =>
  `${y}-${pad(m + 1)}-${pad(d)}T${pad(h)}:${pad(min)}${s ? `:${pad(s)}` : ''}`;

/** The local day of `d` as YYYY-MM-DD. */
export const localDayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * The day in the file that gave measurement `id` for `userId`: the local day of `measuredAt`, or the day
 * before or after when the phone has changed time zone. Null when none gives it.
 */
export function importedMeasurementDayKey(userId: string, id: string, measuredAt: Date): string | null {
  for (const days of [0, -1, 1]) {
    const key = localDayKey(new Date(measuredAt.getFullYear(), measuredAt.getMonth(), measuredAt.getDate() + days));
    if (importedMeasurementId(userId, key) === id) return key;
  }
  return null;
}

/** Every UTC offset in use, in 15 min steps (-14 h … +14 h). */
const OFFSETS_MIN = Array.from({ length: 113 }, (_, i) => (i - 56) * 15);

function* sourceStartGuesses(d: Date, local: string): Generator<string> {
  yield local;
  yield d.toISOString();
  for (const offset of OFFSETS_MIN) {
    const t = new Date(d.getTime() + offset * 60_000);
    yield wallClock(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds());
  }
}

/**
 * The file's start time (`sourceStart`) that gave `workoutId` for `userId`.
 * Tries the two forms the parser writes: the wall clock in this phone's time
 * zone, and UTC ISO for times with a zone; then the wall clock at every other
 * UTC offset, so a changed time zone or a start in a DST gap is found too.
 * Each guess is checked against the id. Null when none gives it.
 */
export function importedWorkoutSourceStart(userId: string, workoutId: string, startedAt: Date): string | null {
  const d = startedAt;
  const local = wallClock(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
  for (const candidate of sourceStartGuesses(d, local)) {
    if (importedWorkoutId(userId, candidate) === workoutId) return candidate;
  }
  return null;
}

/** True for ids made by `uuidv5` (version 5), as Hevy imports are; the app's own rows use random v4 ids. */
export const isDerivedId = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-/i.test(id);

/** A new id for a derived row moved to another user, so two accounts never share one (#205). */
export const adoptedId = (userId: string, oldId: string) => uuidv5(`adopted:${userId}:${oldId}`, HEVY_IMPORT_NAMESPACE);
