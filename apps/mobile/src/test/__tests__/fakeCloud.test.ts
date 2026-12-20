import { createFakeCloud } from '@/test/fakeCloud';

const ALICE = '00000000-0000-4000-8000-0000000000aa';
const BOB = '00000000-0000-4000-8000-0000000000bb';
const WORKOUT = '00000000-0000-4000-8000-000000000901';
const T0 = '2026-12-14T17:00:00.000Z';

const workoutRow = (userId: string) => ({
  id: WORKOUT,
  user_id: userId,
  routine_id: null,
  title: null,
  started_at: T0,
  ended_at: null,
  notes: null,
  visibility: 'followers',
  updated_at: T0,
});

describe('fake cloud server rules', () => {
  test('Given another owner deletes a workout, when the owner inserts it again, then the old tombstone is kept for the first owner', async () => {
    const server = createFakeCloud({ tombstones: true });
    await server.remoteFor(ALICE).upsert('workouts.workouts', [workoutRow(ALICE)]);
    await server.remoteFor(ALICE).remove('workouts.workouts', [WORKOUT]);
    expect(server.tombstones.get(WORKOUT)?.user_id).toBe(ALICE);

    await server.remoteFor(BOB).upsert('workouts.workouts', [workoutRow(BOB)]);

    expect(server.table('workouts.workouts').get(WORKOUT)?.user_id).toBe(BOB);
    expect(server.tombstones.get(WORKOUT)?.user_id).toBe(ALICE);
  });

  test('Given a row owned by another user, when I delete it, then RLS leaves it on the server', async () => {
    const server = createFakeCloud();
    await server.remoteFor(ALICE).upsert('workouts.workouts', [workoutRow(ALICE)]);

    await server.remoteFor(BOB).remove('workouts.workouts', [WORKOUT]);

    expect(server.table('workouts.workouts').has(WORKOUT)).toBe(true);
  });
});
