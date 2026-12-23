/**
 * Sync module: the outbox queue, and pushing it to Supabase with idempotent
 * upserts while the user is signed in. Pulling (feed, own history on a new
 * phone) comes later (#38).
 */
export type { OutboxRow } from '@/db/schema';
export { SYNC_ERRORS } from './errors';
export {
  enqueue,
  readDueOutbox,
  readOutbox,
  resetFailedOutbox,
  rejectionError,
  resetTransportFailedOutbox,
  type QueuedChange,
} from './outbox';
export { adoptLocalUser, type AdoptResult } from './adopt';
export { clearLocalUser } from './clearUser';
export { useAdoptLocalUser, type AdoptState } from './useAdoptLocalUser';
export {
  ENTITIES,
  fromRemoteRow,
  isSyncedEntity,
  remoteColumn,
  SYNCED_ENTITIES,
  toRemoteRow,
  type EntityDefinition,
  type EntityField,
  type SyncedEntity,
  type SyncedRow,
} from './entities';
export {
  BASE_RETRY_MS,
  MAX_RETRY_MS,
  planBatches,
  pushOutbox,
  retryDelayMs,
  type PushResult,
  type RemoteFailure,
  type RemoteResult,
  type RemoteStore,
} from './push';
export { PULL_OVERLAP_MS, pullOwnData, type PullFailure, type PullOutcome, type PullResult, type PullSource, type RemoteSnapshot } from './pull';
export { supabaseRemote } from './remote';
export {
  HEALTHY,
  nextServerHealth,
  parseRetryAfter,
  SERVER_FAILING_NOTICE_MS,
  SERVER_MAX_BACKOFF_MS,
  serverBackoffMs,
  type RoundOutcome,
  type ServerHealth,
} from './serverHealth';
export {
  notifySyncStatus,
  requestSyncNow,
  STALE_AFTER_MS,
  summarizeSyncProblems,
  useSyncStatus,
  workoutSyncProblem,
  type SyncProblem,
} from './status';
export { useOutboxSync, type SyncRemote } from './useOutboxSync';
export { queueWorkoutCompletedPublish, readPendingPublishes, removePendingPublishes } from './pendingPublishes';
export { ownerOf, queueDelete, queueUpsert, writeAndQueue, type QueueDeps } from './writes';
