import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type * as schema from './schema';

/**
 * Any synchronous Drizzle SQLite database with our schema: expo-sqlite in the
 * app, sql.js (in memory) in tests. Code that touches the database takes this
 * as a parameter instead of importing the app's `db`.
 */
export type AppDb = BaseSQLiteDatabase<'sync', unknown, typeof schema>;
