import { getTableColumns } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { bodyMeasurements, exercises, routineExercises, routines, sets, workoutExercises, workouts } from '@/db/schema';
import { createCustomExercise, seedExerciseLibrary } from '@/modules/exercises';
import { saveRoutine, startRoutine, type RepositoryDeps } from '@/modules/routines';
import { readOutbox, SYNCED_ENTITIES, writeAndQueue } from '@/modules/sync';
import { finishWorkout, getWorkoutView, updateSet } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_ID, TEST_EXERCISES } from '@/test/exerciseFixture';

declare const __dirname: string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { existsSync, readdirSync, readFileSync } = require('node:fs') as {
  existsSync: (path: string) => boolean;
  readdirSync: (path: string) => string[];
  readFileSync: (path: string, encoding: 'utf8') => string;
};
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { dirname, join } = require('node:path') as {
  dirname: (path: string) => string;
  join: (...parts: string[]) => string;
};

const USER = '00000000-0000-4000-8000-000000000001';
const BENCH = TEST_BENCH_ID;
const T0 = new Date('2026-12-14T17:00:00.000Z');
const library = TEST_EXERCISES;

const LOCAL_TABLES = {
  'workouts.exercises': exercises,
  'workouts.routines': routines,
  'workouts.routine_exercises': routineExercises,
  'workouts.workouts': workouts,
  'workouts.workout_exercises': workoutExercises,
  'workouts.sets': sets,
  'workouts.body_measurements': bodyMeasurements,
} as const;

function repoRoot(): string {
  let dir = __dirname;
  for (;;) {
    if (existsSync(join(dir, 'supabase', 'migrations'))) return dir;
    const parent = dirname(dir);
    if (parent === dir) throw new Error('Repo root not found');
    dir = parent;
  }
}

/** Splits a SQL statement body on top-level commas (outside parentheses and quotes). */
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
    } else if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
    } else if (ch === ',' && depth === 0) {
      parts.push(body.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(body.slice(start));
  return parts;
}

/**
 * Columns per table in the `workouts` schema after all migrations: parses
 * `create table` and `alter table ... add/drop column` in file order.
 */
function remoteColumns(): Record<string, Set<string>> {
  const migrationsDir = join(repoRoot(), 'supabase', 'migrations');
  const columns: Record<string, Set<string>> = {};
  const ensure = (table: string) => (columns[table] ??= new Set<string>());
  for (const file of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(migrationsDir, file), 'utf8').replace(/--.*$/gm, '');
    for (const match of sql.matchAll(/create table (?:if not exists )?workouts\.(\w+)\s*\(([\s\S]*?)\)\s*;/gi)) {
      for (const part of splitTopLevel(match[2]!)) {
        const def = part.trim();
        if (!def || /^(constraint|primary\s+key|unique|check|foreign\s+key|exclude)\b/i.test(def)) continue;
        const name = def.match(/^"?([a-z_][a-z0-9_]*)"?\s/i)?.[1];
        if (name) ensure(match[1]!).add(name);
      }
    }
    for (const match of sql.matchAll(/alter table (?:if exists )?workouts\.(\w+)\s+([\s\S]*?);/gi)) {
      for (const part of splitTopLevel(match[2]!)) {
        const def = part.trim();
        const added = def.match(/^add column (?:if not exists )?"?(\w+)"?/i);
        if (added) ensure(match[1]!).add(added[1]!);
        const dropped = def.match(/^drop column (?:if exists )?"?(\w+)"?/i);
        if (dropped) columns[match[1]!]?.delete(dropped[1]!);
      }
    }
  }
  return columns;
}

const toSnake = (name: string) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

describe('Sync schema contract: outbox payloads, local tables and Postgres migrations', () => {
  test('Given the modules write every synced entity, then each outbox payload matches both the local schema and the Postgres tables', async () => {
    const db: AppDb = await createTestDb();
    seedExerciseLibrary(db, library);
    let n = 0;
    const deps: RepositoryDeps = {
      db,
      now: () => T0,
      newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
    };

    expect(createCustomExercise(deps, USER, { name: 'Belt Squat', type: 'weight_reps' }).ok).toBe(true);
    const saved = saveRoutine(deps, USER, { name: 'Push A', exercises: [{ exerciseId: BENCH, targetSets: 2 }] });
    if (!saved.ok) throw new Error(saved.code);
    const started = startRoutine(deps, USER, saved.value);
    if (!started.ok) throw new Error(started.code);
    for (const s of getWorkoutView(db, started.value)!.exercises[0]!.sets) {
      updateSet(deps, s.id, { weightKg: 80, reps: 8 }, true);
    }
    expect(finishWorkout(deps, USER, started.value).ok).toBe(true);
    db.transaction((tx) =>
      writeAndQueue(tx, deps, 'workouts.body_measurements', {
        id: deps.newId(),
        userId: USER,
        measuredAt: T0,
        weightKg: 80.5,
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
      }),
    );

    const upserts = readOutbox(db).filter((r) => r.op === 'upsert');
    expect([...new Set(upserts.map((r) => r.entity))].sort()).toEqual([...SYNCED_ENTITIES].sort());

    const remote = remoteColumns();
    for (const entity of SYNCED_ENTITIES) {
      const table = entity.split('.')[1]!;
      const remoteCols = remote[table];
      expect(remoteCols).toBeDefined();
      expect(remoteCols!.size).toBeGreaterThan(0);

      const localTable = LOCAL_TABLES[entity];
      expect(localTable).toBeDefined();
      const localCols = Object.keys(getTableColumns(localTable)).map(toSnake);

      const payloads = upserts.filter((r) => r.entity === entity).map((r) => JSON.parse(r.payload) as Record<string, unknown>);
      expect(payloads.length).toBeGreaterThan(0);
      for (const payload of payloads) {
        const keys = Object.keys(payload);
        // Every payload field must exist on the Postgres table.
        expect(keys.filter((k) => !remoteCols!.has(k))).toEqual([]);
        // Every local column must be sent, so nothing is silently local-only.
        expect(localCols.filter((c) => !keys.includes(c))).toEqual([]);
      }
    }
  });
});
