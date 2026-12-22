import { eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { exercises, routines } from '@/db/schema';
import {
  deleteRoutine,
  getRoutine,
  listRoutines,
  type RepositoryDeps,
  ROUTINE_ERRORS,
  saveRoutine,
  stepSets,
  MAX_SETS,
} from '@/modules/routines';
import { readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const BENCH = 'f0000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000002';
const OHP = 'f0000000-0000-4000-8000-000000000003';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.12 make and edit routines', () => {
  let db: AppDb;
  let deps: RepositoryDeps;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: OHP, name: 'Overhead Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
  });

  const save = (draft: Parameters<typeof saveRoutine>[2]) => {
    const result = saveRoutine(deps, USER, draft);
    if (!result.ok) throw new Error(result.code);
    return result.value;
  };

  it('Given no routines, when I make «Push» with bench (3 sets) and overhead press (2 sets) and save, then «Push» is in the list with 2 exercises', () => {
    expect(listRoutines(db, USER)).toEqual([]);

    save({ name: ' Push ', exercises: [{ exerciseId: BENCH, targetSets: 3 }, { exerciseId: OHP, targetSets: 2 }] });

    const [push] = listRoutines(db, USER);
    expect(push?.name).toBe('Push');
    expect(push?.exercises.map((e) => [e.name, e.targetSets])).toEqual([
      ['Bench Press (Barbell)', 3],
      ['Overhead Press (Barbell)', 2],
    ]);
    // Offline first: the routine and its exercises are queued for sync.
    const queued = readOutbox(db).map((r) => `${r.op} ${r.entity}`);
    expect(queued).toEqual([
      'upsert workouts.routines',
      'upsert workouts.routine_exercises',
      'upsert workouts.routine_exercises',
    ]);
  });

  it('Given a routine with bench, squat, when I move squat to the top, save and open the routine again, then squat is on top', () => {
    const id = save({ name: 'Legs', exercises: [{ exerciseId: BENCH, targetSets: 3 }, { exerciseId: SQUAT, targetSets: 3 }] });
    const before = getRoutine(db, USER, id)!;

    // The editor sends the exercises in their new order, keeping their ids.
    const [bench, squat] = before.exercises;
    save({ id, name: 'Legs', exercises: [squat!, bench!] });

    const after = getRoutine(db, USER, id)!;
    expect(after.exercises.map((e) => e.exerciseId)).toEqual([SQUAT, BENCH]);
    expect(after.exercises.map((e) => e.id)).toEqual([squat!.id, bench!.id]);
  });

  it('Given a routine with bench (3 sets), when I change it to 4 sets and save, then bench has 4 sets the next time I open it', () => {
    const id = save({ name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });
    const [bench] = getRoutine(db, USER, id)!.exercises;

    save({ id, name: 'Push', exercises: [{ ...bench!, targetSets: stepSets(bench!.targetSets, 1) }] });

    expect(getRoutine(db, USER, id)!.exercises[0]!.targetSets).toBe(4);
    expect(stepSets(MAX_SETS, 1)).toBe(MAX_SETS);
    expect(stepSets(1, -1)).toBe(1);
  });

  it('Given a routine, when I remove an exercise and save, then the exercise is gone from the routine', () => {
    const id = save({ name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }, { exerciseId: OHP, targetSets: 2 }] });
    const [bench, ohp] = getRoutine(db, USER, id)!.exercises;

    save({ id, name: 'Push', exercises: [bench!] });

    expect(getRoutine(db, USER, id)!.exercises.map((e) => e.exerciseId)).toEqual([BENCH]);
    const deletes = readOutbox(db).filter((r) => r.op === 'delete');
    expect(deletes.map((r) => [r.entity, r.entityId])).toEqual([['workouts.routine_exercises', ohp!.id]]);
  });

  it('Given a routine «Push», when I save a new or another routine as « push », then I get SP-ROUTINE-007 and nothing is saved (#74)', () => {
    save({ name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });
    const legs = save({ name: 'Legs', exercises: [{ exerciseId: SQUAT, targetSets: 3 }] });
    const queued = readOutbox(db);
    const taken = { ok: false, code: ROUTINE_ERRORS.nameTaken.code };

    expect(saveRoutine(deps, USER, { name: ' push ', exercises: [{ exerciseId: OHP, targetSets: 1 }] })).toEqual(taken);
    expect(saveRoutine(deps, USER, { id: legs, name: 'PUSH', exercises: [{ exerciseId: OHP, targetSets: 1 }] })).toEqual(taken);

    expect(listRoutines(db, USER).map((r) => r.name)).toEqual(['Push', 'Legs']);
    expect(getRoutine(db, USER, legs)!.exercises.map((e) => e.exerciseId)).toEqual([SQUAT]);
    expect(readOutbox(db)).toEqual(queued);
    // The rule is per user.
    expect(saveRoutine(deps, OTHER_USER, { name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 1 }] }).ok).toBe(true);
  });

  it('Given my routine, when I save it with the same name or only other capitals, then it is saved (#74)', () => {
    const id = save({ name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });

    save({ id, name: 'Push', exercises: [{ exerciseId: SQUAT, targetSets: 2 }] });
    save({ id, name: 'PUSH', exercises: [{ exerciseId: SQUAT, targetSets: 2 }] });

    expect(getRoutine(db, USER, id)!.name).toBe('PUSH');
  });

  it('Given two routines with the same name from two offline phones, then both are kept and each can still be saved (#74)', () => {
    const first = save({ name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });
    const second = save({ name: 'Pull', exercises: [{ exerciseId: SQUAT, targetSets: 3 }] });
    // As the other phone's routine arrives through sync: written straight to the table.
    db.update(routines).set({ name: 'Push' }).where(eq(routines.id, second)).run();

    save({ id: first, name: 'Push', exercises: [{ exerciseId: OHP, targetSets: 2 }] });
    save({ id: second, name: 'Push', exercises: [{ exerciseId: OHP, targetSets: 2 }] });

    expect(listRoutines(db, USER).map((r) => r.name)).toEqual(['Push', 'Push']);
  });

  it('Given a routine without a name or without exercises, when I try to save, then it is not saved and I see why', () => {
    expect(saveRoutine(deps, USER, { name: '  ', exercises: [{ exerciseId: BENCH, targetSets: 3 }] })).toEqual({
      ok: false,
      code: ROUTINE_ERRORS.nameMissing.code,
    });
    expect(saveRoutine(deps, USER, { name: 'Push', exercises: [] })).toEqual({ ok: false, code: ROUTINE_ERRORS.noExercises.code });
    expect(saveRoutine(deps, USER, { name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 0 }] })).toEqual({
      ok: false,
      code: ROUTINE_ERRORS.invalidSets.code,
    });
    expect(listRoutines(db, USER)).toEqual([]);
    expect(readOutbox(db)).toEqual([]);
  });

  it('Given a routine, when I delete it, then it is gone from the list', () => {
    const id = save({ name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });

    expect(deleteRoutine(deps, USER, id)).toEqual({ ok: true, value: undefined });

    expect(listRoutines(db, USER)).toEqual([]);
    // Nothing unsynced is left behind; the server gets one delete.
    expect(readOutbox(db).map((r) => `${r.op} ${r.entity}`)).toEqual(['delete workouts.routines']);
  });

  it("Given another user's routine, then I can neither see, change nor delete it", () => {
    const id = save({ name: 'Push', exercises: [{ exerciseId: BENCH, targetSets: 3 }] });

    expect(listRoutines(db, OTHER_USER)).toEqual([]);
    expect(getRoutine(db, OTHER_USER, id)).toBeNull();
    expect(saveRoutine(deps, OTHER_USER, { id, name: 'Mine', exercises: [{ exerciseId: SQUAT, targetSets: 1 }] })).toEqual({
      ok: false,
      code: ROUTINE_ERRORS.notFound.code,
    });
    expect(deleteRoutine(deps, OTHER_USER, id)).toEqual({ ok: false, code: ROUTINE_ERRORS.notFound.code });
    expect(getRoutine(db, USER, id)!.name).toBe('Push');
  });
});
