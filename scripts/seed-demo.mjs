#!/usr/bin/env node
/**
 * One-command idempotent demo data seeder for a dedicated local test profile (#124).
 *
 * Usage:
 *   npm run seed:demo
 *   npm run seed:demo -- --db path/to/local.sqlite
 *
 * Creates (or updates) a local SQLite database with all app migrations applied and
 * seeds the dedicated demo profile (00000000-0000-4000-8000-000000000001) with:
 * - 2 routines (Overkropp A, Underkropp A)
 * - 4 finished workouts (for Previous, history, calendar and stats)
 * - 1 ongoing workout
 *
 * Running the command multiple times never creates duplicates and never touches
 * other users' data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { drizzle } from 'drizzle-orm/sql-js';
import { migrate } from 'drizzle-orm/sql-js/migrator';
import initSqlJs from 'sql.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const drizzleDir = path.join(repoRoot, 'apps/mobile/drizzle');

export const DEMO_USER_ID = '00000000-0000-4000-8000-000000000001';
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

function demoId(kind, index) {
  return `00000000-0000-4000-d300-${String(kind).padStart(4, '0')}${String(index).padStart(8, '0')}`;
}

const DEMO_EXERCISES = [
  {
    id: 'fee12acb-75aa-5991-ad21-fc490ba2b131',
    hevyTemplateId: '79D0BB3A',
    name: 'Bench Press (Barbell)',
    type: 'weight_reps',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps', 'shoulders'],
    equipment: 'barbell',
  },
  {
    id: '467c5644-b803-57c7-bf04-2dd5770e745a',
    hevyTemplateId: '6A6C31A5',
    name: 'Lat Pulldown (Cable)',
    type: 'weight_reps',
    primaryMuscles: ['lats'],
    secondaryMuscles: ['upper_back', 'biceps', 'forearms'],
    equipment: 'machine',
  },
  {
    id: '0bddd01f-f8dc-54b3-95f3-2785cdfb65bb',
    hevyTemplateId: '7B8D84E8',
    name: 'Overhead Press (Barbell)',
    type: 'weight_reps',
    primaryMuscles: ['shoulders'],
    secondaryMuscles: ['triceps', 'abdominals'],
    equipment: 'barbell',
  },
  {
    id: 'cf74c86e-7c20-5f6a-a0fa-02be172fce15',
    hevyTemplateId: 'D04AC939',
    name: 'Squat (Barbell)',
    type: 'weight_reps',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['hamstrings', 'glutes'],
    equipment: 'barbell',
  },
  {
    id: '51c6df7f-712b-5bed-9087-216943458a99',
    hevyTemplateId: '2B4B7310',
    name: 'Romanian Deadlift (Barbell)',
    type: 'weight_reps',
    primaryMuscles: ['hamstrings'],
    secondaryMuscles: ['glutes', 'lower_back', 'upper_back', 'lats'],
    equipment: 'barbell',
  },
  {
    id: '2d9d3fe2-bee1-5bcb-8d61-2d02e148ef52',
    hevyTemplateId: 'C7973E0E',
    name: 'Leg Press (Machine)',
    type: 'weight_reps',
    primaryMuscles: ['quadriceps'],
    secondaryMuscles: ['glutes', 'hamstrings'],
    equipment: 'machine',
  },
];

const [BENCH, PULLDOWN, OHP, SQUAT, RDL, LEG_PRESS] = DEMO_EXERCISES.map((e) => e.id);

const DEMO_ROUTINES = [
  {
    id: demoId(1, 1),
    name: 'Overkropp A',
    exercises: [
      { exerciseId: BENCH, targetSets: 3 },
      { exerciseId: PULLDOWN, targetSets: 3 },
      { exerciseId: OHP, targetSets: 3 },
    ],
  },
  {
    id: demoId(1, 2),
    name: 'Underkropp A',
    exercises: [
      { exerciseId: SQUAT, targetSets: 3 },
      { exerciseId: RDL, targetSets: 3 },
      { exerciseId: LEG_PRESS, targetSets: 3 },
    ],
  },
];

const DEMO_WORKOUTS = [
  {
    id: demoId(2, 1),
    routineId: demoId(1, 1),
    title: 'Overkropp A',
    daysAgo: 10,
    durationMin: 48,
    exercises: [
      { exerciseId: BENCH, sets: [{ w: 80, r: 8, c: true }, { w: 80, r: 8, c: true }, { w: 80, r: 7, c: true }] },
      { exerciseId: PULLDOWN, sets: [{ w: 60, r: 10, c: true }, { w: 60, r: 9, c: true }] },
    ],
  },
  {
    id: demoId(2, 2),
    routineId: demoId(1, 2),
    title: 'Underkropp A',
    daysAgo: 7,
    durationMin: 52,
    exercises: [
      { exerciseId: SQUAT, sets: [{ w: 100, r: 5, c: true }, { w: 100, r: 5, c: true }, { w: 100, r: 5, c: true }] },
      { exerciseId: RDL, sets: [{ w: 90, r: 8, c: true }, { w: 90, r: 8, c: true }] },
    ],
  },
  {
    id: demoId(2, 3),
    routineId: demoId(1, 1),
    title: 'Overkropp A',
    daysAgo: 4,
    durationMin: 50,
    exercises: [
      { exerciseId: BENCH, sets: [{ w: 82.5, r: 8, c: true }, { w: 82.5, r: 8, c: true }, { w: 82.5, r: 8, c: true }] },
      { exerciseId: OHP, sets: [{ w: 50, r: 8, c: true }, { w: 50, r: 7, c: true }] },
    ],
  },
  {
    id: demoId(2, 4),
    routineId: demoId(1, 2),
    title: 'Underkropp A',
    daysAgo: 2,
    durationMin: 55,
    exercises: [
      { exerciseId: SQUAT, sets: [{ w: 105, r: 5, c: true }, { w: 105, r: 5, c: true }, { w: 105, r: 5, c: true }] },
      { exerciseId: LEG_PRESS, sets: [{ w: 160, r: 10, c: true }, { w: 160, r: 10, c: true }] },
    ],
  },
  {
    id: demoId(2, 5),
    routineId: demoId(1, 1),
    title: 'Overkropp A (pågår)',
    daysAgo: 0,
    durationMin: null,
    exercises: [
      { exerciseId: BENCH, sets: [{ w: 85, r: 6, c: true }, { w: 85, r: 6, c: false }] },
      { exerciseId: PULLDOWN, sets: [{ w: 62.5, r: 10, c: false }] },
    ],
  },
];

function parseDbPath(argv) {
  const idx = argv.indexOf('--db');
  if (idx !== -1 && argv[idx + 1]) return path.resolve(process.cwd(), argv[idx + 1]);
  return path.join(repoRoot, '.demo/stormfit-demo.sqlite');
}

/**
 * Databases made by the earlier script recorded migrations as (tag, applied_at), which Drizzle's
 * migrator cannot read. Rewrite that record in Drizzle's format; the data is left as it is.
 */
function convertOldMigrationTable(db) {
  const [columns] = db.exec('PRAGMA table_info(__drizzle_migrations);');
  if (!columns?.values.some((column) => column[1] === 'tag')) return;

  const [rows] = db.exec('SELECT tag FROM __drizzle_migrations;');
  const applied = new Set((rows?.values ?? []).map(([tag]) => String(tag).replace(/\.sql$/, '')));
  const journal = JSON.parse(fs.readFileSync(path.join(drizzleDir, 'meta/_journal.json'), 'utf8'));
  const migrations = readMigrationFiles({ migrationsFolder: drizzleDir });

  db.run('BEGIN TRANSACTION;');
  db.run('DROP TABLE __drizzle_migrations;');
  db.run('CREATE TABLE __drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric);');
  journal.entries.forEach((entry, i) => {
    if (!applied.has(entry.tag)) return;
    db.run('INSERT INTO __drizzle_migrations (hash, created_at) VALUES (?, ?);', [
      migrations[i].hash,
      migrations[i].folderMillis,
    ]);
  });
  db.run('COMMIT;');
}

function applyMigrations(db) {
  db.run('PRAGMA foreign_keys = ON;');
  convertOldMigrationTable(db);
  // Same migrator and metadata table (hash/created_at) that the app and the Jest helper use,
  // so the seeded file is recognised as already migrated.
  migrate(drizzle(db), { migrationsFolder: drizzleDir });
}

/** Seeds the demo profile into an already migrated sql.js database. */
export function seedDemo(db, { now = Date.now } = {}) {
  const nowMs = now();
  db.run('BEGIN TRANSACTION;');
  try {
    for (const ex of DEMO_EXERCISES) {
      db.run(
        `INSERT OR IGNORE INTO exercises (id, hevy_template_id, name, type, primary_muscles, secondary_muscles, equipment, image_urls, default_rest_sec, is_custom, owner_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, '[]', 90, 0, NULL);`,
        [
          ex.id,
          ex.hevyTemplateId,
          ex.name,
          ex.type,
          JSON.stringify(ex.primaryMuscles),
          JSON.stringify(ex.secondaryMuscles),
          ex.equipment,
        ],
      );
    }

    const routinePlaceholders = DEMO_ROUTINES.map(() => '?').join(', ');
    db.run(
      `DELETE FROM routines WHERE owner_id = ? AND id IN (${routinePlaceholders});`,
      [DEMO_USER_ID, ...DEMO_ROUTINES.map((r) => r.id)],
    );
    const workoutPlaceholders = DEMO_WORKOUTS.map(() => '?').join(', ');
    db.run(
      `DELETE FROM workouts WHERE user_id = ? AND id IN (${workoutPlaceholders});`,
      [DEMO_USER_ID, ...DEMO_WORKOUTS.map((w) => w.id)],
    );

    let reSeq = 0;
    for (const r of DEMO_ROUTINES) {
      db.run(
        'INSERT INTO routines (id, owner_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?);',
        [r.id, DEMO_USER_ID, r.name, nowMs, nowMs],
      );
      r.exercises.forEach((ex, position) => {
        db.run(
          `INSERT INTO routine_exercises (id, routine_id, exercise_id, position, target_sets, target_reps_min, target_reps_max, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
          [demoId(3, ++reSeq), r.id, ex.exerciseId, position, ex.targetSets, null, null, nowMs],
        );
      });
    }

    let weSeq = 0;
    let setSeq = 0;
    for (const w of DEMO_WORKOUTS) {
      const startedAt = w.durationMin === null ? nowMs - 20 * MINUTE_MS : nowMs - w.daysAgo * DAY_MS;
      const endedAt = w.durationMin === null ? null : startedAt + w.durationMin * MINUTE_MS;
      const updatedAt = endedAt ?? nowMs;
      db.run(
        `INSERT INTO workouts (id, user_id, routine_id, title, started_at, ended_at, notes, visibility, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL, 'private', ?);`,
        [w.id, DEMO_USER_ID, w.routineId, w.title, startedAt, endedAt, updatedAt],
      );
      w.exercises.forEach((ex, position) => {
        const weId = demoId(4, ++weSeq);
        db.run(
          `INSERT INTO workout_exercises (id, workout_id, exercise_id, position, notes, updated_at)
           VALUES (?, ?, ?, ?, NULL, ?);`,
          [weId, w.id, ex.exerciseId, position, updatedAt],
        );
        ex.sets.forEach((s, setPos) => {
          db.run(
            `INSERT INTO sets (id, workout_exercise_id, position, set_kind, weight_kg, reps, duration_s, distance_m, completed_at, updated_at)
             VALUES (?, ?, ?, 'normal', ?, ?, NULL, NULL, ?, ?);`,
            [demoId(5, ++setSeq), weId, setPos, s.w, s.r, s.c ? updatedAt : null, updatedAt],
          );
        });
      });
    }

    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }

  const finishedWorkoutsCount = DEMO_WORKOUTS.filter((w) => w.durationMin !== null).length;
  return {
    userId: DEMO_USER_ID,
    routinesCount: DEMO_ROUTINES.length,
    finishedWorkoutsCount,
    activeWorkoutsCount: DEMO_WORKOUTS.length - finishedWorkoutsCount,
  };
}

/** Creates or updates a local SQLite file, applies migrations and seeds the demo profile. */
export async function seedDemoFile(dbPath, { now = Date.now } = {}) {
  const SQL = await initSqlJs();
  const existing = fs.existsSync(dbPath) ? fs.readFileSync(dbPath) : undefined;
  const db = new SQL.Database(existing);
  applyMigrations(db);
  const summary = seedDemo(db, { now });
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.writeFileSync(dbPath, Buffer.from(db.export()));
  db.close();
  return summary;
}

async function main() {
  const dbPath = parseDbPath(process.argv.slice(2));
  const summary = await seedDemoFile(dbPath);
  console.log(
    `Demo-profil (${summary.userId}) klargjort i ${path.relative(repoRoot, dbPath)}: ${summary.routinesCount} rutiner, ${summary.finishedWorkoutsCount} fullførte økter, ${summary.activeWorkoutsCount} pågående økt.`,
  );
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
