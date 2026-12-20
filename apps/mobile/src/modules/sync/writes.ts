/** Write helpers: change a synced row in SQLite and queue it in the outbox in the same transaction. */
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

/** Queues an upsert for a local row, with the payload built from the entity mapping. */
export function queueUpsert<E extends SyncedEntity>(tx: Tx, deps: QueueDeps, entity: E, row: SyncedRow<E>): void {
  enqueue(tx, {
    id: deps.newId(),
    entity,
    entityId: String((row as unknown as { id: string }).id),
    op: 'upsert',
    payload: toRemoteRow(entity, row),
    createdAt: deps.now(),
  });
}

/** Queues a delete by entity and id. */
export function queueDelete(tx: Tx, deps: QueueDeps, entity: SyncedEntity, entityId: string): void {
  enqueue(tx, { id: deps.newId(), entity, entityId, op: 'delete', payload: { id: entityId }, createdAt: deps.now() });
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
