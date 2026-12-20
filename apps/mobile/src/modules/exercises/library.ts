import { eq, sql } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { appMeta, exercises, exerciseTypes, type ExerciseType } from '@/db/schema';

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

const isExerciseType = (type: string): type is ExerciseType => (exerciseTypes as readonly string[]).includes(type);

/** Maps a Hevy template to a local exercise row, or null if its type is unknown to us. */
export function toLibraryExercise(t: HevyExerciseTemplate): NewLibraryExercise | null {
  if (!isExerciseType(t.type)) return null;
  return {
    id: t.uuid,
    hevyTemplateId: t.id,
    name: t.title,
    type: t.type,
    primaryMuscles: t.primary_muscle_group ? [t.primary_muscle_group] : [],
    secondaryMuscles: t.secondary_muscle_groups,
    equipment: t.equipment && t.equipment !== 'none' ? t.equipment : null,
    isCustom: false,
    ownerId: null,
  };
}

// SQLite allows at most 999 bound variables per statement; 11 columns × 50 rows stays under it.
const CHUNK = 50;
const HASH_KEY = 'exercise_library_hash';

/** FNV-1a (32-bit) of the list's JSON: cheap, and changes when any field of any exercise changes. */
export function libraryHash(templates: readonly HevyExerciseTemplate[]): string {
  const text = JSON.stringify(templates);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Upserts the bundled exercise list into the local library, keyed on each
 * exercise's stable UUID, so nothing is duplicated. Skipped when this exact
 * list (by content hash) is already seeded, so fixes to names or types reach
 * existing installs.
 */
export function seedExerciseLibrary(db: AppDb, templates: readonly HevyExerciseTemplate[]): { seeded: number } {
  const hash = libraryHash(templates);
  const seededHash = db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, HASH_KEY)).get()?.value;
  if (seededHash === hash) return { seeded: 0 };

  const rows = templates.map(toLibraryExercise).filter((r): r is NewLibraryExercise => r !== null);
  db.transaction((tx) => {
    for (let i = 0; i < rows.length; i += CHUNK) {
      tx.insert(exercises)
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
    tx.insert(appMeta)
      .values({ key: HASH_KEY, value: hash })
      .onConflictDoUpdate({ target: appMeta.key, set: { value: hash } })
      .run();
  });
  return { seeded: rows.length };
}
