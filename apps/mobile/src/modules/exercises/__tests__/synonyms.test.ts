import {
  expandSearchTerm,
  matchMuscleQuery,
  normalizeSearchToken,
  searchMatchRank,
} from '@/modules/exercises';

describe('matchMuscleQuery and search synonyms (#339)', () => {
  test('Given Norwegian and English muscle names, when calling matchMuscleQuery, then the matching primary muscle groups are returned', () => {
    expect(matchMuscleQuery('bryst')).toEqual(['chest']);
    expect(matchMuscleQuery('chest')).toEqual(['chest']);
    expect(matchMuscleQuery('lår')).toEqual(['quadriceps']);
    expect(matchMuscleQuery('quads')).toEqual(['quadriceps']);
    expect(matchMuscleQuery('rygg')).toEqual(['lats', 'upper_back', 'lower_back']);
    expect(matchMuscleQuery('back')).toEqual(['lats', 'upper_back', 'lower_back']);
    expect(matchMuscleQuery('skuldre')).toEqual(['shoulders']);
    expect(matchMuscleQuery('shoulders')).toEqual(['shoulders']);
    expect(matchMuscleQuery('rumpe')).toEqual(['glutes']);
    expect(matchMuscleQuery('bein')).toEqual(['quadriceps', 'hamstrings', 'glutes', 'calves']);
    expect(matchMuscleQuery('legs')).toEqual(['quadriceps', 'hamstrings', 'glutes', 'calves']);
    expect(matchMuscleQuery('korsrygg')).toEqual(['lower_back']);
  });

  test('Given uppercase, Norwegian letters and surrounding whitespace, when calling matchMuscleQuery and normalizeSearchToken, then matches are identical', () => {
    expect(normalizeSearchToken('  Knebøy  ')).toBe('kneboy');
    expect(normalizeSearchToken('ÆØÅ')).toBe('aeoa');

    expect(matchMuscleQuery('  BRYST  ')).toEqual(matchMuscleQuery('bryst'));
    expect(matchMuscleQuery('  LÅR ')).toEqual(matchMuscleQuery('lar'));
    expect(matchMuscleQuery('Skuldre')).toEqual(matchMuscleQuery('skuldre'));
    expect(matchMuscleQuery('  RYGG\t')).toEqual(matchMuscleQuery('rygg'));
  });

  test('Given unknown, empty or whitespace-only queries, when calling matchMuscleQuery, then an empty array is returned without error', () => {
    expect(matchMuscleQuery('')).toEqual([]);
    expect(matchMuscleQuery('   ')).toEqual([]);
    expect(matchMuscleQuery('benkpress')).toEqual([]);
    expect(matchMuscleQuery('ukjent-muskel')).toEqual([]);
  });

  test('Given exact, prefix, short and empty tokens, when calling expandSearchTerm, then synonyms expand predictably', () => {
    expect(expandSearchTerm('')).toEqual([]);
    expect(expandSearchTerm('   ')).toEqual([]);

    // Exact match returns original token plus mapped English terms (does not also add unrelated prefix matches).
    expect(expandSearchTerm('  Knebøy  ')).toEqual(['knebøy', 'squat']);
    expect(expandSearchTerm('benkpress')).toEqual(['benkpress', 'bench press']);
    expect(expandSearchTerm('markløft')).toEqual(['markløft', 'deadlift']);

    // Prefix expansion triggers at >= 3 characters, not for 1–2 character tokens.
    expect(expandSearchTerm('kn')).toEqual(['kn']);
    expect(expandSearchTerm('kne')).toEqual(['kne', 'squat']);
    expect(expandSearchTerm('ned')).toEqual(expect.arrayContaining(['ned', 'lat pulldown', 'triceps pushdown']));

    // Unknown token stays as-is.
    expect(expandSearchTerm('zercher')).toEqual(['zercher']);
  });

  test('Given exercise names and expanded terms, when ranking matches, then starts-with beats word boundary which beats substring', () => {
    const squat = [expandSearchTerm('knebøy')];
    expect(searchMatchRank('Squat (Barbell)', squat)).toBe(0);
    expect(searchMatchRank('Front Squat (Barbell)', squat)).toBe(1);
    expect(searchMatchRank('Bulgarian Split (Squat)', squat)).toBe(1);
    expect(searchMatchRank('HackSquat Machine', squat)).toBe(2);
  });
});
