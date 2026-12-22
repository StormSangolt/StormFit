/** Write helpers: change a synced row in SQLite and queue it in the outbox in the same transaction. */
import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';

import { ENTITIES, toRemoteRow, type SyncedEntity, type SyncedRow } from './entities';
import { enqueue } from './outbox';

type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];

export interface QueueDeps {
  now: () => Date;
  newId: () => string;
}

/**
 * Upserts one local row without queueing anything. Pull uses this to apply a
 * remote row through the same entity mapping as local writes.
 */
export function upsertLocalRow<E extends SyncedEntity>(
  tx: Tx,
  entity: E,
  row: SyncedRow<E> | Record<string, unknown>,
): void {
  const def = ENTITIES[entity];
  tx.insert(def.table)
    .values(row as never)
    .onConflictDoUpdate({ target: def.idColumn, set: row as never })
    .run();
}

/**
 * The user who owns a local row: its own owner field, or its parent's (a set
 * belongs to the user of its workout). The parents must exist in SQLite.
 */
export function ownerOf(tx: Pick<Tx, 'select'>, entity: SyncedEntity, row: object): string {
  let def = ENTITIES[entity];
  let current = row as Record<string, unknown>;
  while (!def.ownerField && def.parent) {
    const parent = ENTITIES[def.parent.entity];
    const found = tx.select().from(parent.table).where(eq(parent.idColumn, String(current[def.parent.field]))).get();
    if (!found) throw new Error(`${entity} row without a parent in ${def.parent.entity}`);
    current = found as Record<string, unknown>;
    def = parent;
  }
  return String(current[def.ownerField!]);
}

/** Queues an upsert for a local row, with the payload built from the entity mapping. */
export function queueUpsert<E extends SyncedEntity>(tx: Tx, deps: QueueDeps, entity: E, row: SyncedRow<E>): void {
  enqueue(tx, {
    id: deps.newId(),
    userId: ownerOf(tx, entity, row),
    entity,
    entityId: String((row as unknown as { id: string }).id),
    op: 'upsert',
    payload: toRemoteRow(entity, row),
    createdAt: deps.now(),
  });
}

/** Queues a delete by entity and id, for the user who owned the row (the local row is usually gone already). */
export function queueDelete(tx: Tx, deps: QueueDeps, userId: string, entity: SyncedEntity, entityId: string): void {
  enqueue(tx, { id: deps.newId(), userId, entity, entityId, op: 'delete', payload: { id: entityId }, createdAt: deps.now() });
}

/**
 * The one way to write a local row: upserts it in SQLite and queues its outbox
 * upsert in the same transaction, with the remote payload built from the same
 * entity description. Callers provide the transaction.
 */
export function writeAndQueue<E extends SyncedEntity>(
  tx: Tx,
  deps: QueueDeps,
  entity: E,
  row: SyncedRow<E>,
): void {
  upsertLocalRow(tx, entity, row);
  queueUpsert(tx, deps, entity, row);
}
