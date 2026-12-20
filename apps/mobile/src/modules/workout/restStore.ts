/** Keeps the running rest in app_meta, so it survives the app being closed. */
import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { appMeta } from '@/db/schema';

import type { RestStore, SavedRest } from './restTimer';

const KEY = 'rest_timer';

/** Keeps the running rest in the local database (app_meta), so it survives the app being closed. */
export function restStore(db: AppDb): RestStore {
  return {
    load: () => {
      const row = db.select({ value: appMeta.value }).from(appMeta).where(eq(appMeta.key, KEY)).get();
      if (!row) return null;
      const saved = JSON.parse(row.value) as Omit<SavedRest, 'endsAt'> & { endsAt: string };
      return { ...saved, endsAt: new Date(saved.endsAt) };
    },
    save: (rest) => {
      if (!rest) return void db.delete(appMeta).where(eq(appMeta.key, KEY)).run();
      const value = JSON.stringify({ ...rest, endsAt: rest.endsAt.toISOString() });
      db.insert(appMeta).values({ key: KEY, value }).onConflictDoUpdate({ target: appMeta.key, set: { value } }).run();
    },
  };
}
