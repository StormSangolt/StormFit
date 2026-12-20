import { randomUUID } from 'expo-crypto';

import { db } from '@/db';

/** The real clock, id generator and database, for route files to hand to modules. */
export const repositoryDeps = {
  db,
  now: () => new Date(),
  newId: () => randomUUID(),
};
