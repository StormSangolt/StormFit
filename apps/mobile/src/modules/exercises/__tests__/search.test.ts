import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import { expandSearchTerm, searchExercises, seedExerciseLibrary } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';
import { TEST_BENCH_TEMPLATE_ID, TEST_EXERCISES } from '@/test/exerciseFixture';

const bundled = TEST_EXERCISES;

describe('1.5 pick exercises from the list', () => {
  let db: AppDb;

  beforeAll(async () => {
    db = await createTestDb();
    seedExerciseLibrary(db, bundled);
  });

  it('Given the seeded library, when I search "bench" and filter on chest, then Bench Press (Barbell) is shown and nothing without chest', () => {
    const results = searchExercises(db, { query: 'bench', muscle: 'chest' });

    expect(results.map((r) => r.name)).toContain('Bench Press (Barbell)');
    expect(results.find((r) => r.name === 'Bench Press (Barbell)')?.hevyTemplateId).toBe(TEST_BENCH_TEMPLATE_ID);
    for (const r of results) {
      expect(r.primaryMuscles).toContain('chest');
      expect(r.name.toLowerCase()).toContain('bench');
    }
  });

  it('matches every word in any order, case-insensitively', () => {
    const names = searchExercises(db, { query: 'DUMBBELL incline' }).map((r) => r.name);
    expect(names).toContain('Incline Bench Press (Dumbbell)');
    for (const n of names) expect(n.toLowerCase()).toMatch(/(?=.*dumbbell)(?=.*incline)/);
  });

  it('filters on equipment, with "none" meaning bodyweight', () => {
    const barbell = searchExercises(db, { query: 'squat', equipment: 'barbell' });
    expect(barbell.length).toBeGreaterThan(0);
    expect(barbell.every((r) => r.equipment === 'barbell')).toBe(true);

    const bodyweight = searchExercises(db, { query: 'jump squat', equipment: 'none' });
    expect(bodyweight.map((r) => r.name)).toContain('Jump Squat');
    expect(bodyweight.every((r) => r.equipment === null)).toBe(true);
  });

  it('Given cable exercises Hevy files under machine, when I filter on cable, then they are shown there and not under machine (#78)', () => {
    const cable = searchExercises(db, { equipment: 'cable' }).map((r) => r.name);
    expect(cable).toEqual(expect.arrayContaining(['Bench Press (Cable)', 'Lat Pulldown (Cable)']));
    expect(cable.every((n) => /cable/i.test(n))).toBe(true);
    expect(searchExercises(db, { equipment: 'machine' }).filter((r) => /cable/i.test(r.name))).toEqual([]);
  });

  it('Given a custom exercise saved with cable, when I filter on cable, then it is shown (#78)', async () => {
    const own = await createTestDb();
    own
      .insert(exercises)
      .values({
        id: 'f0000000-0000-4000-8000-000000000901',
        name: 'Min favoritt',
        type: 'weight_reps',
        primaryMuscles: ['chest'],
        secondaryMuscles: [],
        equipment: 'cable',
        isCustom: true,
        ownerId: 'f0000000-0000-4000-8000-000000000001',
      })
      .run();
    expect(searchExercises(own, { equipment: 'cable' }).map((r) => r.name)).toEqual(['Min favoritt']);
  });

  it('treats % and _ in the search as plain text', () => {
    expect(searchExercises(db, { query: '%' })).toEqual([]);
  });

  it('returns the whole library sorted by name with no filter', () => {
    const all = searchExercises(db);
    expect(all).toHaveLength(bundled.length);
    expect(all.map((r) => r.name)).toEqual([...all.map((r) => r.name)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
  });

  describe('156 Norwegian/English synonym search', () => {
    it('Given the seeded library, when the user searches "knebøy", then relevant Squat exercises appear at the top without requiring English', () => {
      const results = searchExercises(db, { query: 'knebøy' });
      const names = results.map((r) => r.name);

      expect(names).toContain('Squat (Barbell)');
      expect(names[0]!.toLowerCase().startsWith('squat')).toBe(true);
    });

    it('Given common Norwegian exercise names, when searching "benkpress", "markløft", or "nedtrekk", then matching English standard exercises appear at the top', () => {
      const bench = searchExercises(db, { query: 'benkpress' }).map((r) => r.name);
      expect(bench).toContain('Bench Press (Barbell)');
      expect(bench[0]!.toLowerCase().startsWith('bench press')).toBe(true);

      const deadlift = searchExercises(db, { query: 'markløft' }).map((r) => r.name);
      expect(deadlift).toContain('Deadlift (Barbell)');
      expect(deadlift[0]!.toLowerCase().startsWith('deadlift')).toBe(true);

      const pulldown = searchExercises(db, { query: 'nedtrekk' }).map((r) => r.name);
      expect(pulldown).toContain('Lat Pulldown (Cable)');
      expect(pulldown[0]!.toLowerCase().startsWith('lat pulldown')).toBe(true);
    });

    it('Given a multi-word Norwegian query with equipment or partial prefix, when searching "benkpress manualer" or "kneb", then matching exercises are returned', () => {
      const dbBench = searchExercises(db, { query: 'benkpress manualer' }).map((r) => r.name);
      expect(dbBench).toContain('Bench Press (Dumbbell)');
      expect(dbBench.every((n) => n.toLowerCase().includes('bench press') && n.toLowerCase().includes('dumbbell'))).toBe(true);

      const partial = searchExercises(db, { query: 'kneb' }).map((r) => r.name);
      expect(partial).toContain('Squat (Barbell)');
      expect(expandSearchTerm('kneboy')).toContain('squat');
    });

    it('Given a small result limit or a search for "mage", when searching, then top relevance matches survive the limit and unrelated cable exercises are excluded', () => {
      const topOne = searchExercises(db, { query: 'knebøy', limit: 1 });
      expect(topOne).toHaveLength(1);
      expect(topOne[0]!.name.toLowerCase().startsWith('squat')).toBe(true);

      const core = searchExercises(db, { query: 'mage' }).map((r) => r.name);
      expect(core.length).toBeGreaterThan(0);
      expect(core).not.toContain('Bench Press (Cable)');
    });

    it('Given a muscle search via query ("bryst") or muscle filter ("chest"), when searching, then only exercises with chest as primary muscle are returned and secondary-only exercises like triceps extensions or dips are excluded', () => {
      const byQuery = searchExercises(db, { query: 'bryst' });
      expect(byQuery.length).toBeGreaterThan(0);
      expect(byQuery.map((r) => r.name)).toContain('Bench Press (Barbell)');
      for (const r of byQuery) {
        expect(r.primaryMuscles).toContain('chest');
        expect(r.name.toLowerCase()).not.toContain('triceps');
      }

      const byFilter = searchExercises(db, { muscle: 'chest' });
      expect(byFilter.length).toBeGreaterThan(0);
      for (const r of byFilter) {
        expect(r.primaryMuscles).toContain('chest');
      }
      expect(byFilter.map((r) => r.name)).not.toContain('Triceps Dip');
      expect(byFilter.map((r) => r.name)).not.toContain('Wide-Elbow Triceps Press (Dumbbell)');

      const withEquipment = searchExercises(db, { query: 'bryst manualer' });
      expect(withEquipment.map((r) => r.name)).toContain('Bench Press (Dumbbell)');
      for (const r of withEquipment) {
        expect(r.primaryMuscles).toContain('chest');
        expect(r.name.toLowerCase()).toContain('dumbbell');
      }
    });
  });

  describe('240 muscle words also match the name', () => {
    let own: AppDb;
    const add = (n: number, name: string, primaryMuscles: string[] = []) =>
      own
        .insert(exercises)
        .values({
          id: `f0000000-0000-4000-8000-00000000024${n}`,
          name,
          type: 'weight_reps',
          primaryMuscles,
          secondaryMuscles: [],
          isCustom: true,
        })
        .run();
    const found = (query: string) => searchExercises(own, { query }).map((r) => r.name);

    beforeAll(async () => {
      own = await createTestDb();
      add(1, 'Biceps Blaster');
      add(2, 'Preacher Curl', ['biceps']);
      add(3, 'Leg Curl', ['hamstrings']);
      add(4, 'Bench Press', ['chest']);
      add(5, 'Ben (maskin)');
    });

    it('Given a custom exercise "Biceps Blaster" without a primary muscle, when I search "biceps", then it is shown', () => {
      expect(found('biceps')).toContain('Biceps Blaster');
    });

    it('Given the search "biceps", then exercises with biceps as primary muscle are still shown', () => {
      expect(found('biceps')).toEqual(['Biceps Blaster', 'Preacher Curl']);
    });

    it('Given the search "biceps curl", then both words must match, each on name or muscle', () => {
      expect(found('biceps curl')).toEqual(['Preacher Curl']);
    });

    it('Given a short muscle word ("ben"), when searching, then it matches only a whole word in the name, not "Bench"', () => {
      expect(found('ben')).toEqual(['Ben (maskin)', 'Leg Curl']);
    });
  });
});
