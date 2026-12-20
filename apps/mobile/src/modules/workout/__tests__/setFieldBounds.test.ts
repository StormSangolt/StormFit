import { SET_FIELD_MAX, parseField, planSetCommit } from '@/modules/workout';

const { readFileSync } = jest.requireActual('fs') as { readFileSync: (path: string, encoding: 'utf8') => string };

function maxForPostgresType(sqlType: string): number {
  const numeric = /^numeric\(\s*(\d+)\s*,\s*(\d+)\s*\)$/i.exec(sqlType.trim());
  if (numeric) {
    const precision = Number(numeric[1]);
    const scale = Number(numeric[2]);
    return (10 ** precision - 1) / 10 ** scale;
  }
  if (/^integer$/i.test(sqlType.trim())) return 2 ** 31 - 1;
  throw new Error(`Unsupported Postgres type in test: ${sqlType}`);
}

describe('#182 set field upper bounds', () => {
  it('Given weight 10000 kg, when the set is parsed or committed, then the field is marked invalid and nothing is saved', () => {
    expect(parseField('weight', '10000')).toBeUndefined();
    expect(parseField('weight', '100000')).toBeUndefined();
    expect(parseField('weight', '9999.995')).toBeUndefined();
    expect(planSetCommit(['weight', 'reps'], ['10000', '5'], true)).toEqual({
      kind: 'invalid',
      invalidFields: ['weight'],
    });
    expect(planSetCommit(['weight', 'reps'], ['10000', '5'])).toEqual({
      kind: 'invalid',
      invalidFields: ['weight'],
    });
  });

  it('Given weight 9999.99 kg, when the set is parsed or committed, then it is accepted and saved', () => {
    expect(parseField('weight', '9999.99')).toEqual({ weightKg: 9999.99 });
    expect(parseField('weight', '9999,99')).toEqual({ weightKg: 9999.99 });
    expect(planSetCommit(['weight', 'reps'], ['9999,99', '5'], true)).toEqual({
      kind: 'save',
      values: { weightKg: 9999.99, reps: 5 },
      completed: true,
    });
  });

  it('Given reps, floors, or steps at or above integer max, when parsed, then 2147483647 is accepted and 2147483648 is rejected', () => {
    for (const field of ['reps', 'floors', 'steps'] as const) {
      expect(parseField(field, '2147483647')).toEqual({ reps: 2_147_483_647 });
      expect(parseField(field, '2147483648')).toBeUndefined();
    }
    expect(planSetCommit(['weight', 'reps'], ['100', '2147483648'], true)).toEqual({
      kind: 'invalid',
      invalidFields: ['reps'],
    });
  });

  it('Given duration at or above integer max, when parsed, then 2147483647s is accepted and 2147483648s is rejected', () => {
    expect(parseField('duration', '2147483647')).toEqual({ durationS: 2_147_483_647 });
    expect(parseField('duration', '596523:14:07')).toEqual({ durationS: 2_147_483_647 });
    expect(parseField('duration', '2147483648')).toBeUndefined();
    expect(parseField('duration', '596523:14:08')).toBeUndefined();
    expect(planSetCommit(['duration'], ['2147483648'], true)).toEqual({
      kind: 'invalid',
      invalidFields: ['duration'],
    });
  });

  it('Given distance at or above numeric(9,2) max, when parsed as m or km, then 9999999.99 m is accepted and higher values are rejected', () => {
    expect(parseField('distanceM', '9999999.99')).toEqual({ distanceM: 9_999_999.99 });
    expect(parseField('distanceM', '10000000')).toBeUndefined();
    expect(parseField('distanceM', '9999999.995')).toBeUndefined();

    expect(parseField('distanceKm', '9999.99999')).toEqual({ distanceM: 9_999_999.99 });
    expect(parseField('distanceKm', '10000')).toBeUndefined();
    expect(parseField('distanceKm', '9999.999995')).toBeUndefined();
    expect(planSetCommit(['distanceKm', 'duration'], ['10000', '30:00'], true)).toEqual({
      kind: 'invalid',
      invalidFields: ['distanceKm'],
    });
  });

  it('Given an input that overflows JS numbers to Infinity, when parsed, then every field rejects it', () => {
    const huge = '9'.repeat(400);
    for (const field of ['weight', 'reps', 'floors', 'steps', 'duration', 'distanceM', 'distanceKm'] as const) {
      expect(parseField(field, huge)).toBeUndefined();
    }
  });

  it('Given the Postgres workouts.sets migration, then SET_FIELD_MAX matches every numeric and integer column bound', () => {
    const sql = readFileSync('../../supabase/migrations/20261209000200_workouts_schema.sql', 'utf8');
    const tableMatch = /create table workouts\.sets\s*\(([\s\S]*?)\);/i.exec(sql);
    expect(tableMatch).not.toBeNull();
    const body = tableMatch![1]!;

    const columnType = (col: string): string => {
      const m = new RegExp(`\\b${col}\\s+(numeric\\(\\s*\\d+\\s*,\\s*\\d+\\s*\\)|integer\\b)`, 'i').exec(body);
      expect(m).not.toBeNull();
      return m![1]!;
    };

    expect(SET_FIELD_MAX).toEqual({
      weightKg: maxForPostgresType(columnType('weight_kg')),
      reps: maxForPostgresType(columnType('reps')),
      durationS: maxForPostgresType(columnType('duration_s')),
      distanceM: maxForPostgresType(columnType('distance_m')),
    });
  });
});
