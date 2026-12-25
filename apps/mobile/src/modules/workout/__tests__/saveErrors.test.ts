import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { attempt } from '@/lib/result';
import { type LogEntry, setLogSink } from '@/lib/log';
import {
  addExercisesToWorkout,
  addSet,
  deleteSet,
  getActiveWorkoutId,
  getWorkoutView,
  type RepositoryDeps,
  updateSet,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000001';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.18 a failed save says so instead of crashing', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let setId: string;
  let logged: LogEntry[];
  let restoreLog: () => void;

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises).values({ id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' }).run();
    const workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [SQUAT]);
    setId = getWorkoutView(db, workoutId)!.exercises[0]!.sets[0]!.id;
    logged = [];
    restoreLog = setLogSink((e) => logged.push(e));
  });
  afterEach(() => restoreLog());

  it('Given the set is gone, when I leave the field or tick it, then saving fails with a code and nothing is written', () => {
    addSet(deps, getWorkoutView(db, getActiveWorkoutId(db, USER)!)!.exercises[0]!.id); // the only set cannot be deleted
    deleteSet(deps, setId);
    const queued = readOutbox(db).length;

    expect(updateSet(deps, setId, { weightKg: 100, reps: 5 })).toEqual({ ok: false, code: WORKOUT_ERRORS.setNotFound.code });
    expect(updateSet(deps, setId, { weightKg: 100, reps: 5 }, true)).toEqual({ ok: false, code: WORKOUT_ERRORS.setNotFound.code });
    expect(readOutbox(db)).toHaveLength(queued);
  });

  it('Given the database throws while saving, when I save a set, then I get a coded failure and the error is logged with the same code', () => {
    const broken: RepositoryDeps = {
      ...deps,
      db: {
        ...db,
        transaction: () => {
          throw new Error('disk I/O error');
        },
      } as unknown as AppDb,
    };

    const result = attempt(() => updateSet(broken, setId, { reps: 5 }), WORKOUT_ERRORS.saveFailed);

    expect(result).toEqual({ ok: false, code: WORKOUT_ERRORS.saveFailed.code });
    expect(logged).toEqual([expect.objectContaining({ level: 'error', code: WORKOUT_ERRORS.saveFailed.code })]);
  });
});
