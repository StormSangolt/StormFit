import type { SupabaseClient } from '@supabase/supabase-js';
import { asc, eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { bodyMeasurements, type BodyMeasurementRow } from '@/db/schema';
import {
  adoptLocalUser,
  pullOwnData,
  pushOutbox,
  queueDelete,
  readOutbox,
  supabaseRemote,
  writeAndQueue,
} from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { createFakeCloud } from '@/test/fakeCloud';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';
const ACCOUNT = '00000000-0000-4000-8000-0000000000aa';
const M1 = '00000000-0000-4000-8000-000000000301';
const M2 = '00000000-0000-4000-8000-000000000302';
const M3 = '00000000-0000-4000-8000-000000000303';
const T0 = new Date('2026-12-01T08:00:00.000Z');
const T1 = new Date('2026-12-10T08:00:00.000Z');
const T2 = new Date('2026-12-10T09:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

function makeMeasurement(overrides: Partial<BodyMeasurementRow> & { id: string }): BodyMeasurementRow {
  return {
    userId: USER,
    measuredAt: T0,
    weightKg: 80,
    fatPercent: null,
    neckCm: null,
    shoulderCm: null,
    chestCm: null,
    leftBicepCm: null,
    rightBicepCm: null,
    leftForearmCm: null,
    rightForearmCm: null,
    abdomenCm: null,
    waistCm: null,
    hipsCm: null,
    leftThighCm: null,
    rightThighCm: null,
    leftCalfCm: null,
    rightCalfCm: null,
    updatedAt: T0,
    ...overrides,
  };
}

function listMeasurements(db: AppDb, userId: string): BodyMeasurementRow[] {
  return db
    .select()
    .from(bodyMeasurements)
    .where(eq(bodyMeasurements.userId, userId))
    .orderBy(asc(bodyMeasurements.measuredAt))
    .all();
}

describe('#136 body_measurements offline write, push, pull, tombstones and adopt', () => {
  test('Given body measurements logged offline on phone 1, when pushed and pulled on phone 2, then both weight-only and full metrics arrive and stay available offline', async () => {
    const cloud = createFakeCloud({ tombstones: true, serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1000 });
    const phone1 = await createTestDb();
    const deps1 = { now: () => T0, newId: sequentialIds() };

    const dec1 = makeMeasurement({ id: M1, measuredAt: T0, weightKg: 80, updatedAt: T0 });
    const dec10 = makeMeasurement({
      id: M2,
      measuredAt: T1,
      weightKg: 78.25,
      fatPercent: 14.5,
      waistCm: 81.5,
      leftBicepCm: 36.5,
      rightBicepCm: 36.75,
      updatedAt: T1,
    });
    phone1.transaction((tx) => {
      writeAndQueue(tx, deps1, 'workouts.body_measurements', dec1);
      writeAndQueue(tx, deps1, 'workouts.body_measurements', dec10);
    });

    const pushed = await pushOutbox(phone1, cloud.remoteFor(USER), () => T1, USER);
    expect(pushed).toEqual({ pushed: 2 });
    expect(readOutbox(phone1)).toEqual([]);

    // Another user's row on the server must never be pulled into USER's database.
    await cloud.remoteFor(OTHER).upsert('workouts.body_measurements', [
      { id: M3, user_id: OTHER, measured_at: T0.toISOString(), weight_kg: '95.00', updated_at: T0.toISOString() },
    ]);

    const phone2 = await createTestDb();
    const pulled = await pullOwnData(phone2, cloud.remoteFor(USER), USER, { now: () => T2.getTime() });
    expect(pulled).toEqual({
      ok: true,
      value: { routines: 0, workouts: 0, sets: 0, bodyMeasurements: 2, requeued: 0, claimed: 0, missingExercise: 0 },
    });
    expect(readOutbox(phone2)).toEqual([]);

    cloud.setOffline(true);
    expect(listMeasurements(phone2, USER)).toEqual([dec1, dec10]);
  });

  test('Given a body measurement exists on both phones, when phone 1 deletes it, then phone 2 removes it on pull via tombstone', async () => {
    const cloud = createFakeCloud({ tombstones: true, serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1000 });
    const phone1 = await createTestDb();
    const phone2 = await createTestDb();
    const deps1 = { now: () => T0, newId: sequentialIds() };

    const row = makeMeasurement({ id: M1, measuredAt: T0, weightKg: 80, updatedAt: T0 });
    phone1.transaction((tx) => writeAndQueue(tx, deps1, 'workouts.body_measurements', row));
    await pushOutbox(phone1, cloud.remoteFor(USER), () => T0, USER);
    await pullOwnData(phone2, cloud.remoteFor(USER), USER, { now: () => T0.getTime() });
    expect(listMeasurements(phone2, USER)).toHaveLength(1);

    // Phone 1 deletes M1 and pushes the delete -> server writes a body_measurement tombstone.
    phone1.transaction((tx) => {
      tx.delete(bodyMeasurements).where(eq(bodyMeasurements.id, M1)).run();
      queueDelete(tx, { now: () => T1, newId: deps1.newId }, USER, 'workouts.body_measurements', M1);
    });
    cloud.tick(60_000);
    await pushOutbox(phone1, cloud.remoteFor(USER), () => T1, USER);
    expect(cloud.tombstones.get(M1)).toMatchObject({ entity_id: M1, kind: 'body_measurement', user_id: USER });

    // Incremental pull on phone 2 receives the tombstone and deletes M1 locally.
    const pulled = await pullOwnData(phone2, cloud.remoteFor(USER), USER, { now: () => T1.getTime() });
    expect(pulled.ok).toBe(true);
    expect(listMeasurements(phone2, USER)).toEqual([]);
  });

  test('Given phone 1 deletes a body measurement while phone 2 edits it offline, then phone 2 keeps its edit and pushing restores it on the server', async () => {
    const cloud = createFakeCloud({ tombstones: true, serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1000 });
    const phone1 = await createTestDb();
    const phone2 = await createTestDb();
    const deps1 = { now: () => T0, newId: sequentialIds() };
    const deps2 = { now: () => T2, newId: sequentialIds() };

    const row = makeMeasurement({ id: M1, measuredAt: T0, weightKg: 80, updatedAt: T0 });
    phone1.transaction((tx) => writeAndQueue(tx, deps1, 'workouts.body_measurements', row));
    await pushOutbox(phone1, cloud.remoteFor(USER), () => T0, USER);
    await pullOwnData(phone2, cloud.remoteFor(USER), USER, { now: () => T0.getTime() });

    // Phone 1 deletes M1 on the server and pulls so it holds an incremental cursor.
    phone1.transaction((tx) => {
      tx.delete(bodyMeasurements).where(eq(bodyMeasurements.id, M1)).run();
      queueDelete(tx, { now: () => T1, newId: deps1.newId }, USER, 'workouts.body_measurements', M1);
    });
    cloud.tick(60_000);
    await pushOutbox(phone1, cloud.remoteFor(USER), () => T1, USER);
    await pullOwnData(phone1, cloud.remoteFor(USER), USER, { now: () => T1.getTime() });

    // Phone 2 edits M1 offline (pending in outbox) before pulling the tombstone.
    const edited = makeMeasurement({ id: M1, measuredAt: T0, weightKg: 79.4, updatedAt: T2 });
    phone2.transaction((tx) => writeAndQueue(tx, deps2, 'workouts.body_measurements', edited));

    await pullOwnData(phone2, cloud.remoteFor(USER), USER, { now: () => T2.getTime() });
    expect(listMeasurements(phone2, USER)).toEqual([edited]);

    // Pushing phone 2's edit restores the row and clears the server tombstone.
    cloud.tick(60_000);
    const pushed = await pushOutbox(phone2, cloud.remoteFor(USER), () => T2, USER);
    expect(pushed).toEqual({ pushed: 1 });
    expect(cloud.tombstones.has(M1)).toBe(false);

    // Phone 1 pulls incrementally and receives the restored measurement.
    await pullOwnData(phone1, cloud.remoteFor(USER), USER, { now: () => T2.getTime() });
    expect(listMeasurements(phone1, USER)).toEqual([edited]);
  });

  test('Given body measurements exist locally with no pending edit, when pull sees an older remote row, then the server row wins', async () => {
    const cloud = createFakeCloud({ tombstones: true });
    const db = await createTestDb();
    const newer = makeMeasurement({ id: M1, measuredAt: T0, weightKg: 78.5, updatedAt: T2 });
    db.insert(bodyMeasurements).values(newer).run();

    await cloud.remoteFor(USER).upsert('workouts.body_measurements', [
      { id: M1, user_id: USER, measured_at: T0.toISOString(), weight_kg: 80, updated_at: T0.toISOString() },
    ]);

    const pulled = await pullOwnData(db, cloud.remoteFor(USER), USER);
    expect(pulled.ok && pulled.value.bodyMeasurements).toBe(1);
    expect(listMeasurements(db, USER)[0]?.weightKg).toBe(80);
  });

  test('Given body measurements saved in offline mode, when the user signs in, then adoptLocalUser moves them and sync pushes them under the account', async () => {
    const db = await createTestDb();
    const deps = { now: () => T0, newId: sequentialIds() };
    const row = makeMeasurement({ id: M1, userId: USER, measuredAt: T0, weightKg: 80, updatedAt: T0 });
    db.transaction((tx) => writeAndQueue(tx, deps, 'workouts.body_measurements', row));

    expect(adoptLocalUser(db, USER, ACCOUNT)).toEqual({ workouts: 0, routines: 0, bodyMeasurements: 1 });
    expect(listMeasurements(db, USER)).toEqual([]);
    expect(listMeasurements(db, ACCOUNT)).toEqual([{ ...row, userId: ACCOUNT }]);

    const cloud = createFakeCloud({ tombstones: true });
    const result = await pushOutbox(db, cloud.remoteFor(ACCOUNT), () => T1, ACCOUNT);
    expect(result).toEqual({ pushed: 1 });
    expect(cloud.table('workouts.body_measurements').get(M1)?.user_id).toBe(ACCOUNT);
  });

  test('Given the server does not have body_measurements deployed yet, when pull fetches own data, then it succeeds with no body measurements', async () => {
    const stubClient = (tableError: { code: string; message: string }): SupabaseClient => {
      const query = (table: string) => {
        const result = table === 'body_measurements' ? { data: null, error: tableError, status: 404 } : { data: [], error: null, status: 200 };
        const chain = {
          select: () => chain,
          order: () => chain,
          limit: () => chain,
          gt: () => chain,
          eq: () => chain,
          then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
        };
        return chain;
      };
      return { schema: () => ({ from: query }) } as unknown as SupabaseClient;
    };

    for (const code of ['PGRST205', '42P01']) {
      const result = await supabaseRemote(stubClient({ code, message: 'relation does not exist' })).fetchOwnData(USER);
      expect(result).toEqual({
        ok: true,
        data: { exercises: [], routines: [], routineExercises: [], workouts: [], workoutExercises: [], sets: [], bodyMeasurements: [], tombstones: [] },
      });
    }

    const denied = await supabaseRemote(stubClient({ code: '42501', message: 'permission denied' })).fetchOwnData(USER);
    expect(denied).toMatchObject({ ok: false, message: 'permission denied' });
  });
});
