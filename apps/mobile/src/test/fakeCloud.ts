import {
  ENTITIES,
  isSyncedEntity,
  remoteColumn,
  SYNCED_ENTITIES,
  type PullFailure,
  type PullSource,
  type RemoteResult,
  type RemoteSnapshot,
  type RemoteStore,
} from '@/modules/sync';

type Row = Record<string, unknown>;

/** A server-side deletion marker, shaped like `workouts.tombstones`. */
export interface FakeTombstone {
  entity_id: string;
  kind: 'workout' | 'routine' | 'body_measurement' | 'routine_exercise' | 'workout_exercise' | 'set';
  user_id: unknown;
  deleted_at?: string;
  [key: string]: unknown;
}

export type FakeRemote = RemoteStore & PullSource;

export interface FakeCloudOptions {
  /** Stamp each stored row with `server_updated_at` and honor `since` in fetchOwnData. */
  serverUpdatedAt?: boolean;
  /** Server clock start when stamping (default epoch). */
  serverTime?: Date;
  /** Advance the server clock by this many ms per stored row when stamping. */
  advancePerRowMs?: number;
  /** Refuse an upsert whose parent row is missing with 409, like Postgres foreign keys. */
  foreignKeys?: boolean;
  /** Delete child rows with their parent and clear workouts.routine_id when a routine is deleted. */
  cascade?: boolean;
  /** Keep a tombstone for each deleted row (not for rows that cascade with it); re-inserting the row clears it, except for a workout exercise. */
  tombstones?: boolean;
  /** Start offline. */
  offline?: boolean;
  /** Entity ids whose upserts are rejected with 400, like a check constraint. Mutable. */
  rejectIds?: Set<string>;
}

/** Snapshot captured when `publishCompletedWorkouts` publishes a workout.completed.v1 event (#37). */
export interface FakePublishedWorkout {
  workoutId: string;
  visibility: unknown;
  exerciseIds: string[];
  setIds: string[];
}

export interface FakeCloud {
  /** The server for a request with no RLS ownership checks. */
  remote: FakeRemote;
  /** The server seen by an authenticated user: writes check row ownership like RLS. */
  remoteFor(userId: string): FakeRemote;
  /** Rows per entity, keyed by row id. */
  tables: Map<string, Map<string, Row>>;
  table(entity: string): Map<string, Row>;
  /** Tombstones keyed by entity id; tests may add stale ones directly. */
  tombstones: Map<string, FakeTombstone>;
  /** Every row sent in an upsert, including failed attempts. */
  sent: Row[];
  /** How many times each row id was included in an upsert request. */
  attemptsByEntityId: Map<string, number>;
  /** Events published via `publishCompletedWorkouts` (again only when the workout has changed). */
  publishedWorkouts: FakePublishedWorkout[];
  /** Every `publishCompletedWorkouts` call, including idempotent retries. */
  publishCalls: string[][];
  /** Number of stored rows in one entity, optionally for one owner. */
  countOf(entity: string, owner?: string): number;
  setOffline(value: boolean): void;
  /** Store the next upsert batch, then report a network error (lost reply). */
  loseNextReply(): void;
  /** Fail the next `publishCompletedWorkouts` call with this status and message (or network error if status is null). */
  failNextPublish(status?: number | null, message?: string): void;
  /** Reject the next upsert requests with this status and message. */
  failNextUpserts(count: number, status?: number, message?: string): void;
  /** Run `fn` during the next `publishCompletedWorkouts` call, after the server has published. */
  whilePublishing(fn: () => void): void;
  /** Run `fn` during the next upsert request, before it is stored or rejected. */
  whileSending(fn: () => void): void;
  /** Move the server clock by `ms` (for `server_updated_at` and tombstone times). */
  tick(ms: number): void;
}

const TOMBSTONE_KIND: Record<string, FakeTombstone['kind']> = {
  'workouts.workouts': 'workout',
  'workouts.routines': 'routine',
  'workouts.body_measurements': 'body_measurement',
  'workouts.routine_exercises': 'routine_exercise',
  'workouts.workout_exercises': 'workout_exercise',
  'workouts.sets': 'set',
};

const RLS_MESSAGE = 'new row violates row-level security policy';
const NETWORK_MESSAGE = 'Network request failed';

const key = (entity: string, id: string) => `${entity}:${id}`;

/** Required parent links from the shared entity mapping, plus Postgres's nullable workout->routine FK. */
const FOREIGN_KEYS: Record<string, { entity: string; column: string; nullable?: boolean }[]> = {};
const CHILDREN = new Map<string, { entity: string; column: string }[]>();
for (const entity of SYNCED_ENTITIES) {
  const def = ENTITIES[entity];
  const keys: { entity: string; column: string; nullable?: boolean }[] = [];
  if (def.parent) {
    const column = remoteColumn(entity, def.parent.field);
    keys.push({ entity: def.parent.entity, column });
    const list = CHILDREN.get(def.parent.entity) ?? [];
    list.push({ entity, column });
    CHILDREN.set(def.parent.entity, list);
  }
  if (entity === 'workouts.workouts') {
    keys.push({ entity: 'workouts.routines', column: remoteColumn(entity, 'routineId'), nullable: true });
  }
  FOREIGN_KEYS[entity] = keys;
}

/**
 * A configurable in-memory Postgres/PostgREST stand-in for sync tests.
 * It models the parts sync relies on: parent FK/cascade, RLS ownership (with
 * `remoteFor`), tombstones and server_updated_at. It does not validate column
 * checks or the exercise/user foreign keys; tests needing a rejection pass
 * `rejectIds` or a failure hook.
 */
export function createFakeCloud(options: FakeCloudOptions = {}): FakeCloud {
  const serverUpdatedAt = options.serverUpdatedAt ?? false;
  const advancePerRowMs = options.advancePerRowMs ?? 0;
  const foreignKeys = options.foreignKeys ?? true;
  const cascade = options.cascade ?? true;
  const keepTombstones = options.tombstones ?? false;
  const rejectIds = options.rejectIds ?? new Set<string>();

  let offline = options.offline ?? false;
  let loseNext = false;
  let failNext = 0;
  let failStatus = 400;
  let failMessage = 'row violates check constraint';
  let nextPublishFailure: { status: number | null; message: string } | null = null;
  let duringUpsert: (() => void) | undefined;
  let duringPublish: (() => void) | undefined;
  let serverTime = (options.serverTime ?? new Date(0)).getTime();

  const tables = new Map<string, Map<string, Row>>();
  const owners = new Map<string, string>();
  const tombstones = new Map<string, FakeTombstone>();
  const sent: Row[] = [];
  const attemptsByEntityId = new Map<string, number>();
  /** Content each workout was last published with, like `completed_published_content`. */
  const publishedContent = new Map<string, string>();
  const publishedWorkouts: FakePublishedWorkout[] = [];
  const publishCalls: string[][] = [];

  const table = (entity: string): Map<string, Row> => {
    let rows = tables.get(entity);
    if (!rows) {
      rows = new Map<string, Row>();
      tables.set(entity, rows);
    }
    return rows;
  };

  const inferOwner = (entity: string, row: Row): string | undefined => {
    if (!isSyncedEntity(entity)) {
      const value = row.user_id ?? row.owner_id;
      return value === undefined || value === null ? undefined : String(value);
    }
    const def = ENTITIES[entity];
    if (def.ownerField) {
      const value = row[remoteColumn(entity, def.ownerField)];
      return value === undefined || value === null ? undefined : String(value);
    }
    if (def.parent) {
      const parentId = row[remoteColumn(entity, def.parent.field)];
      if (parentId === undefined || parentId === null) return undefined;
      const stored = owners.get(key(def.parent.entity, String(parentId)));
      if (stored !== undefined) return stored;
      const parentRow = table(def.parent.entity).get(String(parentId));
      return parentRow ? inferOwner(def.parent.entity, parentRow) : undefined;
    }
    return undefined;
  };

  const deleteRow = (entity: string, id: string): void => {
    for (const child of CHILDREN.get(entity) ?? []) {
      for (const [childId, childRow] of [...table(child.entity)]) {
        if (String(childRow[child.column]) !== id) continue;
        deleteRow(child.entity, childId);
        tombstones.delete(childId); // Like track_child_tombstone(): the parent's tombstone covers it.
      }
    }
    table(entity).delete(id);
    owners.delete(key(entity, id));
    if (entity === 'workouts.workouts') publishedContent.delete(id);
  };

  const stamp = (): string => {
    serverTime += advancePerRowMs;
    return new Date(serverTime).toISOString();
  };

  const makeRemote = (actingUser: string | undefined): FakeRemote => ({
    async upsert(entity, rows): Promise<RemoteResult> {
      if (offline) return { ok: false, message: NETWORK_MESSAGE };
      for (const row of rows) {
        const id = String(row.id);
        attemptsByEntityId.set(id, (attemptsByEntityId.get(id) ?? 0) + 1);
      }
      sent.push(...rows);
      const hook = duringUpsert;
      duringUpsert = undefined;
      hook?.();

      if (new Set(rows.map((r) => String(r.id))).size !== rows.length) {
        return { ok: false, message: 'row affected twice', status: 400 };
      }
      if (failNext > 0) {
        failNext--;
        return { ok: false, message: failMessage, status: failStatus };
      }
      for (const row of rows) {
        if (rejectIds.has(String(row.id))) {
          return { ok: false, message: 'row violates check constraint', status: 400 };
        }
      }

      if (actingUser) {
        for (const row of rows) {
          const id = String(row.id);
          const existingOwner = owners.get(key(entity, id));
          if (existingOwner !== undefined && existingOwner !== actingUser) {
            return { ok: false, message: RLS_MESSAGE, status: 403 };
          }
          if (!isSyncedEntity(entity)) continue;
          const def = ENTITIES[entity];
          if (def.ownerField) {
            const value = row[remoteColumn(entity, def.ownerField)];
            if (value !== undefined && value !== null && String(value) !== actingUser) {
              return { ok: false, message: RLS_MESSAGE, status: 403 };
            }
          }
          if (def.parent) {
            // Like `with check (exists (...))`: the parent must exist and be owned by the acting user.
            const parentId = String(row[remoteColumn(entity, def.parent.field)]);
            const parentRow = table(def.parent.entity).get(parentId);
            const parentOwner = parentRow
              ? (owners.get(key(def.parent.entity, parentId)) ?? inferOwner(def.parent.entity, parentRow))
              : undefined;
            if (parentOwner !== actingUser) {
              return { ok: false, message: RLS_MESSAGE, status: 403 };
            }
          }
        }
      }

      if (foreignKeys) {
        for (const row of rows) {
          for (const fk of FOREIGN_KEYS[entity] ?? []) {
            const value = row[fk.column];
            if (fk.nullable && (value === null || value === undefined)) continue;
            if (!table(fk.entity).has(String(value))) {
              return { ok: false, message: `fk ${entity}`, status: 409 };
            }
          }
        }
      }

      for (const row of rows) {
        const id = String(row.id);
        const owner = actingUser ?? inferOwner(entity, row) ?? owners.get(key(entity, id));
        const tombstoneKind = TOMBSTONE_KIND[entity];
        if (keepTombstones && tombstoneKind && tombstoneKind !== 'workout_exercise') {
          // Like clear_tombstone() and track_child_tombstone(): only the same owner's tombstone of the same kind.
          const tombstone = tombstones.get(id);
          if (tombstone && tombstone.kind === tombstoneKind && owner !== undefined && String(tombstone.user_id) === owner) {
            tombstones.delete(id);
          }
        }
        if (owner !== undefined) owners.set(key(entity, id), owner);
        const stored: Row = serverUpdatedAt ? { ...row, server_updated_at: stamp() } : { ...row };
        table(entity).set(id, stored);
      }
      if (loseNext) {
        loseNext = false;
        return { ok: false, message: NETWORK_MESSAGE };
      }
      return { ok: true };
    },

    async remove(entity, ids): Promise<RemoteResult> {
      if (offline) return { ok: false, message: NETWORK_MESSAGE };
      for (const id of ids) {
        const row = table(entity).get(id);
        if (actingUser && row) {
          const owner = owners.get(key(entity, id)) ?? inferOwner(entity, row);
          // RLS hides other users' rows from delete: nothing is deleted.
          if (owner !== undefined && owner !== actingUser) continue;
        }
        const kind = TOMBSTONE_KIND[entity];
        if (keepTombstones && row && kind) {
          const tombstone: FakeTombstone = {
            entity_id: id,
            kind,
            user_id: owners.get(key(entity, id)) ?? inferOwner(entity, row) ?? row.user_id ?? row.owner_id,
          };
          if (serverUpdatedAt) tombstone.deleted_at = stamp();
          tombstones.set(id, tombstone);
        }
        if (entity === 'workouts.routines' && cascade) {
          const routineColumn = remoteColumn('workouts.workouts', 'routineId');
          for (const workout of table('workouts.workouts').values()) {
            if (String(workout[routineColumn]) !== id) continue;
            workout[routineColumn] = null;
            // ON DELETE SET NULL is an update, so workouts_stamp_server_updated_at fires.
            if (serverUpdatedAt) workout.server_updated_at = stamp();
          }
        }
        if (cascade) {
          deleteRow(entity, id);
        } else {
          table(entity).delete(id);
          owners.delete(key(entity, id));
        }
      }
      return { ok: true };
    },

    async publishCompletedWorkouts(workoutIds): Promise<RemoteResult> {
      if (offline) return { ok: false, message: NETWORK_MESSAGE };
      publishCalls.push([...workoutIds]);
      if (nextPublishFailure) {
        const failure = nextPublishFailure;
        nextPublishFailure = null;
        return failure.status === null
          ? { ok: false, message: failure.message }
          : { ok: false, message: failure.message, status: failure.status };
      }
      for (const id of new Set(workoutIds)) {
        const workout = table('workouts.workouts').get(id);
        if (!workout || workout.ended_at === null || workout.ended_at === undefined) continue;
        if (actingUser) {
          const owner = owners.get(key('workouts.workouts', id)) ?? inferOwner('workouts.workouts', workout);
          if (owner !== undefined && owner !== actingUser) continue;
        }
        const exerciseIds = [...table('workouts.workout_exercises').values()]
          .filter((we) => String(we.workout_id) === id)
          .map((we) => String(we.id));
        const exerciseSet = new Set(exerciseIds);
        const ownSets = [...table('workouts.sets').values()].filter((s) => exerciseSet.has(String(s.workout_exercise_id)));
        const setIds = ownSets.map((s) => String(s.id));
        const content = JSON.stringify([
          workout.notes,
          workout.visibility,
          exerciseIds,
          ownSets.map((s) => [s.id, s.set_kind, s.weight_kg, s.reps, s.completed_at]),
        ]);
        if (publishedContent.get(id) === content) continue;
        publishedContent.set(id, content);
        publishedWorkouts.push({ workoutId: id, visibility: workout.visibility, exerciseIds, setIds });
      }
      const hook = duringPublish;
      duringPublish = undefined;
      hook?.();
      return { ok: true };
    },

    async fetchOwnData(userId, since = null): Promise<{ ok: true; data: RemoteSnapshot } | PullFailure> {
      if (offline) return { ok: false, message: NETWORK_MESSAGE };
      const after = serverUpdatedAt && since ? Date.parse(since) : null;
      const data: RemoteSnapshot = {
        exercises: [],
        routines: [],
        routineExercises: [],
        workouts: [],
        workoutExercises: [],
        sets: [],
        bodyMeasurements: [],
        tombstones: [],
      };
      for (const entity of SYNCED_ENTITIES) {
        const rows = [...table(entity).values()].filter((row) => {
          const owner = owners.get(key(entity, String(row.id))) ?? inferOwner(entity, row);
          if (owner !== userId) return false;
          if (after !== null) {
            const updatedAt = row.server_updated_at;
            if (typeof updatedAt !== 'string' || Date.parse(updatedAt) <= after) return false;
          }
          return true;
        });
        data[ENTITIES[entity].snapshotKey] = rows;
      }
      data.tombstones = [...tombstones.values()].filter((tombstone) => {
        if (String(tombstone.user_id) !== userId) return false;
        if (after !== null && (typeof tombstone.deleted_at !== 'string' || Date.parse(tombstone.deleted_at) <= after)) return false;
        return true;
      });
      return { ok: true, data };
    },
  });

  const remote = makeRemote(undefined);
  return {
    remote,
    remoteFor: (userId) => makeRemote(userId),
    tables,
    table,
    tombstones,
    sent,
    attemptsByEntityId,
    publishedWorkouts,
    publishCalls,
    countOf: (entity, owner) => {
      if (owner === undefined) return table(entity).size;
      return [...table(entity).keys()].filter((id) => owners.get(key(entity, id)) === owner).length;
    },
    setOffline: (value) => void (offline = value),
    loseNextReply: () => void (loseNext = true),
    failNextPublish: (status = null, message = NETWORK_MESSAGE) => {
      nextPublishFailure = { status, message };
    },
    failNextUpserts: (count, status = 400, message = 'row violates check constraint') => {
      failNext = count;
      failStatus = status;
      failMessage = message;
    },
    whilePublishing: (fn) => void (duringPublish = fn),
    whileSending: (fn) => void (duringUpsert = fn),
    tick: (ms) => void (serverTime += ms),
  };
}
