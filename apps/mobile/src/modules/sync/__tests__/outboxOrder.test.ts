import { sql } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { outbox } from '@/db/schema';
import { enqueue, readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';

const T0 = new Date('2026-12-10T17:00:00.000Z');

describe('sync queue order', () => {
  let db: AppDb;

  beforeEach(async () => {
    db = await createTestDb();
  });

  const change = (id: string, entity: string) => ({
    id,
    userId: '00000000-0000-4000-8000-000000000001',
    entity,
    entityId: `${entity}-1`,
    op: 'upsert' as const,
    payload: {},
    createdAt: T0,
  });

  it('Given three changes queued in the same millisecond, when sync reads the queue, then it gets them in the order they were queued', () => {
    // Ids sort the other way round, so neither id nor time can explain the order.
    enqueue(db, change('ffffffff-0000-4000-8000-000000000003', 'workouts.workouts'));
    enqueue(db, change('88888888-0000-4000-8000-000000000002', 'workouts.workout_exercises'));
    enqueue(db, change('00000000-0000-4000-8000-000000000001', 'workouts.sets'));

    expect(readOutbox(db).map((r) => r.entity)).toEqual(['workouts.workouts', 'workouts.workout_exercises', 'workouts.sets']);
    expect(readOutbox(db, 1).map((r) => r.entity)).toEqual(['workouts.workouts']);
  });

  it('Given a queued row that is changed in place, then it keeps its place in the queue', () => {
    enqueue(db, change('a', 'workouts.workouts'));
    enqueue(db, change('b', 'workouts.sets'));
    db.update(outbox).set({ payload: '{"routine_id":null}' }).where(sql`${outbox.id} = 'a'`).run();

    expect(readOutbox(db).map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('Given the first rows were sent and removed, when more is queued, then it still comes after what is left', () => {
    enqueue(db, change('a', 'workouts.workouts'));
    enqueue(db, change('b', 'workouts.sets'));
    db.delete(outbox).where(sql`${outbox.id} = 'a'`).run();
    enqueue(db, { ...change('c', 'workouts.sets'), entityId: 'workouts.sets-2' });

    expect(readOutbox(db).map((r) => r.id)).toEqual(['b', 'c']);
  });

  it('Given two rows with the same order number, then the database refuses the second', () => {
    enqueue(db, change('a', 'workouts.workouts'));
    const seq = readOutbox(db)[0]!.seq;
    expect(() =>
      db.insert(outbox).values({ id: 'x', seq, entity: 'e', entityId: 'e', op: 'upsert', payload: '{}', createdAt: T0 }).run(),
    ).toThrow();
  });
});
