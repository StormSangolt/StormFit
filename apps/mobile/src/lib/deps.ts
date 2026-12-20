import type { AppDb } from '@/db';

/** What module logic needs from the outside: the database, a clock and an id generator. Tests pass fixed ones. */
export interface RepositoryDeps {
  db: AppDb;
  now: () => Date;
  newId: () => string;
}
