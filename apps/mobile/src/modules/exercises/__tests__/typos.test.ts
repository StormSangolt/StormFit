import type { AppDb } from '@/db';
import { searchExercises, seedExerciseLibrary } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';
import { TEST_EXERCISES } from '@/test/exerciseFixture';

import { correctTypo, isOneTypoAway } from '../typos';

describe('search with a typo (#298)', () => {
  let db: AppDb;
  const names = (query: string) => searchExercises(db, { query }).map((r) => r.name);

  beforeAll(async () => {
    db = await createTestDb();
    seedExerciseLibrary(db, TEST_EXERCISES);
  });

  it.each([
    ['a wrong letter', 'bemch'],
    ['a missing letter', 'bech'],
    ['an extra letter', 'bennch'],
    ['two swapped letters', 'bnech'],
  ])('Given %s, when I search, then the exercise is still shown', (_kind, query) => {
    expect(names(query)).toEqual(names('bench'));
    expect(names(query)).toContain('Bench Press (Barbell)');
  });

  it('Given one misspelled word and one right word, then both still have to match', () => {
    expect(names('bnech dumbbell')).toEqual(names('bench dumbbell'));
  });

  it('Given Norwegian words, then exercise and muscle names are found', () => {
    expect(names('knebåy')).toEqual(expect.arrayContaining(names('knebøy')));
    expect(names('knbøy')).toContain('Squat (Barbell)');
    expect(names('brsyt').length).toBeGreaterThan(0);
  });

  it('Given a word that finds something, then near matches are not added', () => {
    const exact = names('press');
    expect(exact.length).toBeGreaterThan(0);
    for (const name of exact) expect(name.toLowerCase()).toContain('press');
  });

  it('Given a word of three letters or fewer, then it must be right', () => {
    expect(names('rwo')).toEqual([]);
    expect(correctTypo('rwo', ['Row'])).toEqual({ terms: [], muscles: [] });
  });

  it('Given nonsense, then nothing is shown', () => {
    expect(names('zzzzzz')).toEqual([]);
  });

  it('counts exactly one typo', () => {
    expect(isOneTypoAway('squat', 'squta')).toBe(true);
    expect(isOneTypoAway('squat', 'squat')).toBe(false);
    expect(isOneTypoAway('squat', 'sqaut')).toBe(true);
    expect(isOneTypoAway('squat', 'sqtau')).toBe(false);
  });
});
