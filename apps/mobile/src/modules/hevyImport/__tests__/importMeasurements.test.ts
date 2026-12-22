import { asc, eq } from 'drizzle-orm';

import type { AppDb } from '@/db';
import { bodyMeasurements } from '@/db/schema';
import { OFFLINE_USER_ID } from '@/lib/offlineMode';
import { importHevyMeasurements, parseHevyMeasurementsCsv } from '@/modules/hevyImport';
import { deleteBodyWeight, listBodyWeights, logBodyWeight } from '@/modules/profile';
import { adoptLocalUser, pullOwnData, pushOutbox, readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { createFakeCloud } from '@/test/fakeCloud';

jest.mock('@/modules/auth', () => ({
  useAuth: () => ({ session: { user: { id: '00000000-0000-4000-8000-000000000001' } }, offline: true }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/i18n', () => ({ LANGUAGE_CHOICES: ['system', 'nb', 'en'], setLanguage: jest.fn(), storedLanguageChoice: () => 'system' }));
jest.mock('expo-sqlite', () => ({
  ...jest.requireActual('expo-sqlite'),
  addDatabaseChangeListener: () => ({ remove: () => undefined }),
}));

const { readFileSync } = jest.requireActual('fs') as { readFileSync: (path: string, encoding: 'utf8') => string };
const SAMPLE = readFileSync('src/modules/hevyImport/__tests__/fixtures/measurements-sample.csv', 'utf8');
const USER = '00000000-0000-4000-8000-0000000000aa';
const OTHER = '00000000-0000-4000-8000-0000000000bb';
const NOW = new Date(2026, 11, 10, 18);

const parse = (text = SAMPLE) => {
  const parsed = parseHevyMeasurementsCsv(text);
  if (!parsed.ok) throw new Error(parsed.code);
  return parsed.value;
};

async function phone(seed = 0) {
  const db = await createTestDb();
  let n = seed;
  return { db, now: () => NOW, newId: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` };
}
const rowsOf = (db: AppDb, userId = USER) =>
  db.select().from(bodyMeasurements).where(eq(bodyMeasurements.userId, userId)).orderBy(asc(bodyMeasurements.measuredAt)).all();
const imported = (result: ReturnType<typeof importHevyMeasurements>) => {
  if (!result.ok) throw new Error(result.code);
  return result.value;
};

describe('#60 Hevy measurements import', () => {
  test('Given a valid measurements.csv, when I import it, then the days are saved with null for empty fields and queued for sync', async () => {
    const deps = await phone();
    const plan = imported(importHevyMeasurements(deps, USER, parse()));

    expect(plan).toMatchObject({ added: 3, filled: 0, alreadyImported: 0, futureDays: 0 });
    expect(plan.skipped).toEqual({ badDates: 1, emptyRows: 1, invalidValues: 1, mergedRows: 1 });
    const rows = rowsOf(deps.db);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ weightKg: 80.12, fatPercent: 15.5, chestCm: 100, waistCm: 82, neckCm: null, hipsCm: null });
    expect(rows[0]!.measuredAt).toEqual(new Date(2026, 11, 1, 12));
    // Two rows on 3 Dec are one day: the first weight counts, the neck is added, and 0 is not a measurement.
    expect(rows[1]).toMatchObject({ weightKg: 79.5, neckCm: 38, waistCm: null });
    expect(rows[2]).toMatchObject({ weightKg: null, waistCm: 81 });
    expect(readOutbox(deps.db).map((r) => [r.entity, r.op, r.entityId])).toEqual(
      rows.map((r) => ['workouts.body_measurements', 'upsert', r.id]),
    );
  });

  test('Given the same file twice, also on another phone, when imported, then there are no duplicates', async () => {
    const cloud = createFakeCloud();
    const a = await phone();
    const b = await phone(500);
    importHevyMeasurements(a, USER, parse());
    const queued = readOutbox(a.db).length;
    expect(imported(importHevyMeasurements(a, USER, parse()))).toMatchObject({ added: 0, filled: 0, alreadyImported: 3, rows: [] });
    expect(readOutbox(a.db)).toHaveLength(queued);

    importHevyMeasurements(b, USER, parse());
    await pushOutbox(a.db, cloud.remoteFor(USER), undefined, USER);
    const pushed = await pushOutbox(b.db, cloud.remoteFor(USER), undefined, USER);
    expect(pushed.failedCode).toBeUndefined();
    expect(cloud.countOf('workouts.body_measurements', USER)).toBe(3);
  });

  test('Given a weight I logged myself that day, when I import, then my weight is kept and only empty fields are filled', async () => {
    const deps = await phone();
    const logged = logBodyWeight(deps, USER, { date: new Date(2026, 11, 1), weightKg: 81 });
    if (!logged.ok) throw new Error(logged.code);

    expect(imported(importHevyMeasurements(deps, USER, parse()))).toMatchObject({ added: 2, filled: 1 });
    expect(rowsOf(deps.db)).toHaveLength(3);
    expect(rowsOf(deps.db)[0]).toMatchObject({ id: logged.value.id, weightKg: 81, fatPercent: 15.5, waistCm: 82 });
    expect(imported(importHevyMeasurements(deps, USER, parse())).rows).toEqual([]);
  });

  test('Given days in the future, when I import, then they are left out', async () => {
    const deps = await phone();
    const plan = imported(importHevyMeasurements(deps, USER, parse('date,weight_kg\n2026-12-10,80\n2026-12-11,80')));
    expect(plan).toMatchObject({ added: 1, futureDays: 1 });
  });

  test('Given dates in other forms and pounds and inches, when parsed, then the day and units are right', () => {
    const file = parse('date,weight_lbs,waist_in\n1 Dec 2026,100,10\n2026-12-02,,20\n2026-12-03T23:30:00Z,200,\n2026-12-04 06:10:00,150,');
    expect(file.measurements.map((m) => [m.dayKey, m.values.weightKg, m.values.waistCm])).toEqual([
      ['2026-12-01', 45.36, 25.4],
      ['2026-12-02', null, 50.8],
      ['2026-12-03', 90.72, null],
      ['2026-12-04', 68.04, null],
    ]);
    expect(parseHevyMeasurementsCsv('title,start_time\nPush,x')).toMatchObject({ ok: false, code: 'SP-IMPORT-001' });
  });

  test('Given an import in offline mode, when two people sign in, then each account gets its own rows and a new import adds nothing', async () => {
    const cloud = createFakeCloud();
    const ids: string[][] = [];
    for (const [i, user] of [USER, OTHER].entries()) {
      const deps = await phone(i * 500);
      importHevyMeasurements(deps, OFFLINE_USER_ID, parse());
      adoptLocalUser(deps.db, OFFLINE_USER_ID, user);

      ids.push(rowsOf(deps.db, user).map((r) => r.id));
      expect(readOutbox(deps.db).map((r) => r.entityId)).toEqual(ids[i]);
      expect(readOutbox(deps.db).map((r) => (JSON.parse(r.payload) as { id: string }).id)).toEqual(ids[i]);
      expect(imported(importHevyMeasurements(deps, user, parse())).rows).toEqual([]);
      const pushed = await pushOutbox(deps.db, cloud.remoteFor(user), undefined, user);
      expect(pushed.failedCode).toBeUndefined();
      expect(cloud.countOf('workouts.body_measurements', user)).toBe(3);
    }
    expect(ids[0]!.some((id) => ids[1]!.includes(id))).toBe(false);

    // The same file imported while signed in gives the ids the adopted rows got.
    const signedIn = await phone(2000);
    importHevyMeasurements(signedIn, USER, parse());
    expect(rowsOf(signedIn.db).map((r) => r.id)).toEqual(ids[0]);
  });

  test('Given the account already has the import on this phone, when offline data is moved, then an equal copy is dropped and an edited one is kept', async () => {
    const deps = await phone();
    importHevyMeasurements(deps, USER, parse());
    importHevyMeasurements(deps, OFFLINE_USER_ID, parse());
    logBodyWeight(deps, OFFLINE_USER_ID, { date: new Date(2026, 11, 1), weightKg: 85 });

    adoptLocalUser(deps.db, OFFLINE_USER_ID, USER);

    const rows = rowsOf(deps.db);
    expect(rows).toHaveLength(4);
    expect(rows.map((r) => r.weightKg)).toEqual(expect.arrayContaining([80.12, 85, 79.5, null]));
    const local = new Set(rows.map((r) => r.id));
    expect(readOutbox(deps.db).every((r) => local.has(r.entityId) && r.userId === USER)).toBe(true);
  });

  test('Given an import on one phone, when another phone pulls, then the measurements arrive there', async () => {
    const cloud = createFakeCloud({ tombstones: true, serverUpdatedAt: true, serverTime: NOW, advancePerRowMs: 1000 });
    const a = await phone();
    importHevyMeasurements(a, USER, parse());
    await pushOutbox(a.db, cloud.remoteFor(USER), undefined, USER);
    const b = await phone(500);
    await pullOwnData(b.db, cloud.remoteFor(USER), USER);
    expect(rowsOf(b.db).map((r) => r.id)).toEqual(rowsOf(a.db).map((r) => r.id));
  });

  test('Given an imported day with a weight and other measurements, when I delete the weight, then the other measurements are kept', async () => {
    const deps = await phone();
    importHevyMeasurements(deps, USER, parse());
    const day = rowsOf(deps.db)[0]!;

    expect(deleteBodyWeight(deps, USER, day.id)).toMatchObject({ ok: true });

    expect(listBodyWeights(deps.db, USER).some((w) => w.id === day.id)).toBe(false);
    expect(rowsOf(deps.db)[0]).toMatchObject({ id: day.id, weightKg: null, fatPercent: 15.5, waistCm: 82 });
    expect(readOutbox(deps.db).some((r) => r.op === 'delete')).toBe(false);
  });
});
