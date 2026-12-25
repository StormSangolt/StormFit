/** Which starter exercises have a Hevy exercise to take their place, once the Hevy list is seeded over the starter list. */
import { and, inArray, like, not } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';

export interface StarterReplacement {
  /** The Hevy exercise that takes the starter exercise's place. */
  id: string;
  /** Takes its place for sets with extra weight, when `id` has no weight field; otherwise null. */
  weightedId: string | null;
}

/** Template ids in `starter-exercises.json` start with this; Hevy's never do. */
export const STARTER_PREFIX = 'starter-';
/** Starter exercises whose Hevy name differs. All others have the same name in both lists. */
const HEVY_NAMES: Readonly<Record<string, string>> = { 'starter-015': 'Triceps Pushdown' };
/** The starter Pull Up has optional extra weight; Hevy has one exercise without a weight field and one with it. */
const WEIGHTED_NAMES: Readonly<Record<string, string>> = { 'starter-013': 'Pull Up (Weighted)' };

/**
 * Starter exercise id -> its replacement (#142). Empty with only the starter list or only the Hevy
 * list. A starter exercise without a match of the right type is left out, so it stays in use.
 */
export function starterReplacements(db: Pick<AppDb, 'select'>): Map<string, StarterReplacement> {
  const result = new Map<string, StarterReplacement>();
  const columns = { id: exercises.id, templateId: exercises.hevyTemplateId, name: exercises.name, type: exercises.type };
  const isStarter = like(exercises.hevyTemplateId, `${STARTER_PREFIX}%`);
  const starters = db.select(columns).from(exercises).where(isStarter).all();
  if (starters.length === 0) return result;

  const names = starters.flatMap((s) => [
    HEVY_NAMES[s.templateId!] ?? s.name,
    ...(WEIGHTED_NAMES[s.templateId!] ? [WEIGHTED_NAMES[s.templateId!]!] : []),
  ]);
  // Custom exercises have no template id, so they never match.
  const hevy = new Map(
    db
      .select(columns)
      .from(exercises)
      .where(and(not(isStarter), inArray(exercises.name, names)))
      .all()
      .map((e) => [e.name, e]),
  );
  for (const starter of starters) {
    const match = hevy.get(HEVY_NAMES[starter.templateId!] ?? starter.name);
    if (!match) continue;
    if (match.type === starter.type) {
      result.set(starter.id, { id: match.id, weightedId: null });
      continue;
    }
    // Another type has other fields: only safe when sets with weight have somewhere to go.
    const weighted = hevy.get(WEIGHTED_NAMES[starter.templateId!] ?? '');
    if (weighted?.type === starter.type) result.set(starter.id, { id: match.id, weightedId: weighted.id });
  }
  return result;
}
