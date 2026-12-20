import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';

import type { AppDb } from '@/db';
import * as schema from '@/db/schema';

/** Fresh in-memory SQLite with the app's real migrations applied. Tests only. */
export async function createTestDb(): Promise<AppDb> {
  const SQL = await initSqlJs();
  const sqlite = new SQL.Database();
  sqlite.run('PRAGMA foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  // Relative to apps/mobile, where Jest runs.
  migrate(db, { migrationsFolder: 'drizzle' });
  return db;
}
