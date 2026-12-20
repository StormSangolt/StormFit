/**
 * One shared listener for local database changes, so a write refreshes each
 * screen once instead of once per changed row.
 *
 * SQLite reports every row a transaction touches (ticking a set: the set and
 * an outbox row; moving an exercise: every position and its outbox rows).
 * Re-running every screen's reads for each of those made the app slow with a
 * long history. Changes are now batched into one flush, and outbox-only
 * changes (nothing on screen reads the outbox) are ignored.
 */

/** Tables no screen reads; changes to them never refresh the UI. */
const IGNORED_TABLES = new Set(['outbox']);

export interface DbChanges {
  /** Calls `listener` once per batch of changes with the tables touched. Returns the unsubscribe function. */
  subscribe(listener: (tables: ReadonlySet<string>) => void): () => void;
  /** Report one changed row (from the SQLite change listener). */
  onChange(tableName: string): void;
  /** Monotonic counter incremented on every non-ignored table change. */
  version(): number;
}

/** `schedule` runs the flush later, after the rest of the batch has arrived (a timer in the app). */
export function createDbChanges(schedule: (flush: () => void) => void): DbChanges {
  const listeners = new Set<(tables: ReadonlySet<string>) => void>();
  let dirty = new Set<string>();
  let pending = false;
  let currentVersion = 0;
  const flush = () => {
    pending = false;
    const tables = dirty;
    dirty = new Set();
    for (const listener of [...listeners]) listener(tables);
  };
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    onChange(tableName) {
      if (IGNORED_TABLES.has(tableName)) return;
      currentVersion += 1;
      dirty.add(tableName);
      if (pending) return;
      pending = true;
      schedule(flush);
    },
    version() {
      return currentVersion;
    },
  };
}

/**
 * Flush right after the current synchronous SQLite transaction finishes emitting
 * its row changes, without waiting a full 16 ms frame.
 */
export const BATCH_MS = 0;
