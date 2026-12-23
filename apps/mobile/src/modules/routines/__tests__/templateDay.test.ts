import { eq } from 'drizzle-orm';

import { appMeta, routines } from '@/db/schema';
import { seedExerciseLibrary } from '@/modules/exercises';
import {
  addMissingRoutines,
  deleteRoutine,
  finishWorkoutAndUpdateRoutine,
  getRoutine,
  isTemplateDayAdded,
  listRoutines,
  type RepositoryDeps,
  ROUTINE_TEMPLATES,
  saveRoutine,
  startRoutine,
  templateToRoutineDraft,
} from '@/modules/routines';
import { pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import { getWorkoutView, updateSet } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { createFakeCloud, type FakeCloud } from '@/test/fakeCloud';
import { TEMPLATE_TEST_LIBRARY as library } from '@/test/templateLibrary';

const USER = '00000000-0000-4000-8000-000000000001';
const T0 = new Date('2026-12-23T12:00:00.000Z');
const push = ROUTINE_TEMPLATES[0]!.days[0]!;
const drafts = ROUTINE_TEMPLATES[0]!.days.map((day, i) => templateToRoutineDraft(day, ['Push', 'Pull', 'Legs'][i]!, library));
const pushDay = { id: push.id, name: 'Push' };

async function phone(prefix: string): Promise<RepositoryDeps> {
  const db = await createTestDb();
  seedExerciseLibrary(db, library);
  let n = 0;
  return { db, now: () => T0, newId: () => `00000000-0000-4000-${prefix}-${String(++n).padStart(12, '0')}` };
}

function copyPush(deps: RepositoryDeps): string {
  const saved = saveRoutine(deps, USER, drafts[0]!);
  if (!saved.ok) throw new Error(saved.code);
  return saved.value;
}

/** Saves the routine from the editor's draft, which does not know where it came from. */
function rename(deps: RepositoryDeps, id: string, name: string) {
  const { exercises } = getRoutine(deps.db, USER, id)!;
  expect(saveRoutine(deps, USER, { id, name, exercises }).ok).toBe(true);
}

async function sync(deps: RepositoryDeps, server: FakeCloud) {
  await pushOutbox(deps.db, server.remote, deps.now, USER);
  const pulled = await pullOwnData(deps.db, server.remote, USER, { now: () => T0.getTime(), newId: deps.newId });
  expect(pulled.ok).toBe(true);
}

describe('75 a routine remembers the ready-made day it came from', () => {
  let a: RepositoryDeps;
  beforeEach(async () => {
    a = await phone('a000');
  });

  test('Given a ready-made day, when I copy it, then the routine and its outbox row hold the day; my own routine holds none', () => {
    const id = copyPush(a);
    expect(getRoutine(a.db, USER, id)!.templateDayId).toBe('push');
    const queued = readOutbox(a.db).find((r) => r.entityId === id)!;
    expect(JSON.parse(queued.payload)).toMatchObject({ template_day_id: 'push' });

    const own = saveRoutine(a, USER, { name: 'Mine', exercises: drafts[0]!.exercises });
    expect(own.ok && getRoutine(a.db, USER, own.value)!.templateDayId).toBeNull();
  });

  test('Given a copied day, when I rename it, then the day still counts as added, and adding the program skips it', () => {
    rename(a, copyPush(a), 'Press');
    expect(isTemplateDayAdded(listRoutines(a.db, USER), pushDay)).toBe(true);

    expect(addMissingRoutines(a, USER, drafts).ok).toBe(true);
    expect(listRoutines(a.db, USER).map((r) => [r.name, r.templateDayId]).sort()).toEqual([
      ['Legs', 'legs'],
      ['Press', 'push'],
      ['Pull', 'pull'],
    ]);
  });

  test('Given a renamed copy, when I delete it, then the day can be copied again', () => {
    const id = copyPush(a);
    rename(a, id, 'Press');
    expect(deleteRoutine(a, USER, id).ok).toBe(true);
    expect(isTemplateDayAdded(listRoutines(a.db, USER), pushDay)).toBe(false);
    expect(getRoutine(a.db, USER, copyPush(a))!.templateDayId).toBe('push');
  });

  test('Given a copied day, when finishing a workout updates the routine, then it keeps the day', () => {
    const id = copyPush(a);
    const started = startRoutine(a, USER, id);
    if (!started.ok) throw new Error(started.code);
    const set = getWorkoutView(a.db, started.value)!.exercises[0]!.sets[0]!;
    expect(updateSet(a, set.id, { weightKg: 60, reps: 8 }, true).ok).toBe(true);
    expect(finishWorkoutAndUpdateRoutine(a, USER, started.value).ok).toBe(true);
    const routine = getRoutine(a.db, USER, id)!;
    expect(routine.exercises).toHaveLength(1);
    expect(routine.templateDayId).toBe('push');
  });

  test('Given a renamed copy on phone A, when both phones sync twice, then phone B has it once with the day and refuses a second copy', async () => {
    const b = await phone('b000');
    const server = createFakeCloud({ serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1_000 });
    rename(a, copyPush(a), 'Press');
    for (let round = 0; round < 2; round++) {
      await sync(a, server);
      await sync(b, server);
    }
    expect(server.countOf('workouts.routines')).toBe(1);
    expect(listRoutines(b.db, USER).map((r) => [r.name, r.templateDayId])).toEqual([['Press', 'push']]);
    expect(isTemplateDayAdded(listRoutines(b.db, USER), pushDay)).toBe(true);
  });

  test('Given an older app version pulled the routine without the day, when the updated app syncs, then it pulls everything once and gets the day', async () => {
    const b = await phone('b000');
    const server = createFakeCloud({ serverUpdatedAt: true, serverTime: T0, advancePerRowMs: 1_000 });
    const id = copyPush(a);
    await sync(a, server);
    await sync(b, server);
    // As the old version left it: no day, and a version 2 cursor past the routine.
    b.db.update(routines).set({ templateDayId: null }).where(eq(routines.id, id)).run();
    const key = `pull_cursor:${USER}`;
    const cursor = JSON.parse(b.db.select().from(appMeta).where(eq(appMeta.key, key)).get()!.value) as object;
    const old = JSON.stringify({ ...cursor, v: 2, at: new Date(T0.getTime() + 3_600_000).toISOString(), settled: true });
    b.db.update(appMeta).set({ value: old }).where(eq(appMeta.key, key)).run();

    await sync(b, server);
    expect(getRoutine(b.db, USER, id)!.templateDayId).toBe('push');
  });
});
