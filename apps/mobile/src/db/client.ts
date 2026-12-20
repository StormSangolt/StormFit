import { drizzle } from 'drizzle-orm/expo-sqlite';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseSync } from 'expo-sqlite';

import migrations from '../../drizzle/migrations';
import * as schema from './schema';

const sqlite = openDatabaseSync('stormfit.db', { enableChangeListener: true });
// SQLite leaves foreign keys off unless asked, per connection.
sqlite.execSync('PRAGMA foreign_keys = ON');

export const db = drizzle(sqlite, { schema });
export type Db = typeof db;

/** Runs pending local migrations. Call once, at the root of the app. */
export function useLocalDbMigrations() {
  return useMigrations(db, migrations);
}
