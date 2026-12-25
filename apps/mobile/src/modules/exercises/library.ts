import { eq, sql } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { appMeta, exercises, exerciseTypes, type ExerciseType } from '@/db/schema';

import equipmentOverrides from './equipmentOverrides.json';

/** One entry in assets/data/starter-exercises.json or local assets/data/hevy-exercises.json (written by scripts/fetch-hevy-exercises.mjs). */
export interface HevyExerciseTemplate {
  /** Our stable UUID, derived from the Hevy id. */
  uuid: string;
  /** Hevy's exercise_template_id. */
  id: string;
  title: string;
  type: string;
  primary_muscle_group: string | null;
  secondary_muscle_groups: string[];
  equipment: string | null;
}

export type NewLibraryExercise = typeof exercises.$inferInsert;

/** Hevy template id -> equipment that replaces Hevy's value. */
export type EquipmentOverrides = Readonly<Record<string, string>>;

/**
 * Hevy tags bar and dip-station bodyweight exercises (Pull Up, Chin Up, Dips,
 * Muscle Up and their weighted variants) as `machine` (#138); these ids get the
 * listed equipment instead, and so do cable exercises without «Cable» in the
 * title (#78). Assisted variants stay `machine` (assist machine).
 * Holds template ids only, never Hevy rows. Also read by
 * `scripts/exercise-library-migration.mjs` so the server library matches.
 */
export const EQUIPMENT_OVERRIDES: EquipmentOverrides = equipmentOverrides;

/**
 * Hevy has no cable equipment: it files cable exercises under `machine` and says «Cable» in the title (#78).
 * Same rule in `scripts/exercise-library-migration.mjs`.
 */
const libraryEquipment = (t: HevyExerciseTemplate): string | null =>
  t.equipment === 'machine' && /\bcable\b/i.test(t.title) ? 'cable' : t.equipment;

/** Raise when the mapping in `toLibraryExercise` changes, so existing installs are seeded again. */
const MAPPING_VERSION = 2;

const isExerciseType = (type: string): type is ExerciseType => (exerciseTypes as readonly string[]).includes(type);

/** Maps a Hevy template to a local exercise row, or null if its type is unknown to us. */
export function toLibraryExercise(
  t: HevyExerciseTemplate,
  overrides: EquipmentOverrides = EQUIPMENT_OVERRIDES,
): NewLibraryExercise | null {
  if (!isExerciseType(t.type)) return null;
  const equipment = overrides[t.id] ?? libraryEquipment(t);
  return {
    id: t.uuid,
    hevyTemplateId: t.id,
    name: t.title,
    type: t.type,
    primaryMuscles: t.primary_muscle_group ? [t.primary_muscle_group] : [],
    secondaryMuscles: t.secondary_muscle_groups,
    equipment: equipment && equipment !== 'none' ? equipment : null,
    isCustom: false,
    ownerId: null,
  };
}

// SQLite allows at most 999 bound variables per statement; 11 columns × 50 rows stays under it.
const CHUNK = 50;
const HASH_KEY = 'exercise_library_hash';

/** FNV-1a (32-bit) of the mapping version and the list's and overrides' JSON: cheap, and changes when any of them does. */
export function libraryHash(
  templates: readonly HevyExerciseTemplate[],
  overrides: EquipmentOverrides = EQUIPMENT_OVERRIDES,
): string {
  const text = MAPPING_VERSION + JSON.stringify(templates) + JSON.stringify(overrides);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** A library exercise as the ready-made programs need it: local id, Hevy template id and name. */
export type LibraryEntry = Pick<HevyExerciseTemplate, 'uuid' | 'id' | 'title'>;

/** The library stored on this phone, built in or fetched from the server. Custom exercises are not part of it. */
export function listLibraryEntries(db: Pick<AppDb, 'select'>): LibraryEntry[] {
  return db
    .select({ uuid: exercises.id, id: exercises.hevyTemplateId, title: exercises.name })
    .from(exercises)
    .where(eq(exercises.isCustom, false))
    .all()
    .flatMap(({ id, ...rest }) => (id === null ? [] : [{ ...rest, id }]));
}

type LibraryDb = Pick<AppDb, 'insert'>;

/** Adds the exercises or updates them, by id. Used for the bundled list and the one from the server (#365). */
export function upsertLibrary(db: LibraryDb, rows: readonly NewLibraryExercise[]): void {
  for (let i = 0; i < rows.length; i += CHUNK) {
    db.insert(exercises)
      .values(rows.slice(i, i + CHUNK))
      .onConflictDoUpdate({
        target: exercises.id,
        set: {
          hevyTemplateId: sql`excluded.hevy_template_id`,
          name: sql`excluded.name`,
          type: sql`excluded.type`,
          primaryMuscles: sql`excluded.primary_muscles`,
          secondaryMuscles: sql`excluded.secondary_muscles`,
          equipment: sql`excluded.equipment`,
        },
      })
      .run();
  }
}

/** Remembers a value about the library on this phone. */
export function saveLibraryMeta(db: LibraryDb, key: string, value: string): void {
  db.insert(appMeta).values({ key, value }).onConflictDoUpdate({ target: appMeta.key, set: { value } }).run();
}

/**
 * Upserts the bundled exercise list into the local library, keyed on each
 * exercise's stable UUID, so nothing is duplicated. Skipped when this exact
 * list and overrides (by content hash) are already seeded, so fixes to names,
 * types or equipment reach existing installs.
 */
export function seedExerciseLibrary(
  db: AppDb,
  templates: readonly HevyExerciseTemplate[],
  overrides: EquipmentOverrides = EQUIPMENT_OVERRIDES,
): { seeded: number } {
  const hash = libraryHash(templates, overrides);
  const seededHash = db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, HASH_KEY)).get()?.value;
  if (seededHash === hash) return { seeded: 0 };

  const rows = templates
    .map((t) => toLibraryExercise(t, overrides))
    .filter((r): r is NewLibraryExercise => r !== null);
  db.transaction((tx) => {
    upsertLibrary(tx, rows);
    saveLibraryMeta(tx, HASH_KEY, hash);
  });
  return { seeded: rows.length };
}
