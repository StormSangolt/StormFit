import { createFakeCloud } from '@/test/fakeCloud';

const ALICE = '00000000-0000-4000-8000-0000000000aa';
const BOB = '00000000-0000-4000-8000-0000000000bb';
const WORKOUT = '00000000-0000-4000-8000-000000000901';
const ROUTINE = '00000000-0000-4000-8000-000000000902';
const EXERCISE = '00000000-0000-4000-8000-000000000903';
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

const routineRow = (userId: string | null) => ({ id: ROUTINE, user_id: userId, title: 'Push', updated_at: T0 });

const routineExerciseRow = { id: EXERCISE, routine_id: ROUTINE, updated_at: T0 };

describe('fake cloud server rules', () => {
  test('Given a child row with a missing or ownerless parent, when I upsert it with RLS on, then it is rejected with 403', async () => {
    const server = createFakeCloud();
    const upsertChild = () => server.remoteFor(ALICE).upsert('workouts.routine_exercises', [routineExerciseRow]);

    expect(await upsertChild()).toMatchObject({ ok: false, status: 403 });

    server.table('workouts.routines').set(ROUTINE, routineRow(null));
    expect(await upsertChild()).toMatchObject({ ok: false, status: 403 });

    expect(server.table('workouts.routine_exercises').size).toBe(0);
  });

  test('Given a workout that uses a routine, when the routine is deleted, then the workout gets a new server_updated_at', async () => {
    const server = createFakeCloud({ serverUpdatedAt: true, serverTime: new Date(T0) });
    const remote = server.remoteFor(ALICE);
    await remote.upsert('workouts.routines', [routineRow(ALICE)]);
    await remote.upsert('workouts.workouts', [{ ...workoutRow(ALICE), routine_id: ROUTINE }]);
    server.tick(1000);

    await remote.remove('workouts.routines', [ROUTINE]);

    const pulled = await remote.fetchOwnData(ALICE, T0);
    expect(pulled.ok && pulled.data.workouts).toEqual([
      expect.objectContaining({ id: WORKOUT, routine_id: null, server_updated_at: '2026-12-14T17:00:01.000Z' }),
    ]);
  });

  test('Given rows and tombstones without an owner, when I fetch my own data, then only mine are returned', async () => {
    const server = createFakeCloud();
    server.table('workouts.routines').set(ROUTINE, routineRow(null));
    server.tombstones.set(EXERCISE, { entity_id: EXERCISE, kind: 'routine', user_id: null });
    await server.remoteFor(ALICE).upsert('workouts.workouts', [workoutRow(ALICE)]);

    const pulled = await server.remoteFor(ALICE).fetchOwnData(ALICE);

    expect(pulled.ok && pulled.data).toMatchObject({ routines: [], workouts: [{ id: WORKOUT }], tombstones: [] });
  });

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
