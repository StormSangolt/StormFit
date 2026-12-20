import {
  EQUIPMENT_OPTIONS,
  MUSCLE_OPTIONS,
  validateCustomExercise,
} from '@/modules/exercises';

describe('Custom exercise validation (#317)', () => {
  test('Given a valid name and type, when validating, then the trimmed name and values are returned', () => {
    const result = validateCustomExercise({
      name: '  Nordic Hamstring Curl  ',
      type: 'bodyweight_weighted',
      primaryMuscle: 'hamstrings',
      equipment: 'barbell',
    });

    expect(result).toEqual({
      ok: true,
      value: {
        name: 'Nordic Hamstring Curl',
        type: 'bodyweight_weighted',
        primaryMuscle: 'hamstrings',
        equipment: 'barbell',
      },
    });
  });

  test('Given an empty, one-character or too long name, when validating, then it fails with code name', () => {
    expect(validateCustomExercise({ name: '', type: 'weight_reps' })).toEqual({ ok: false, code: 'name' });
    expect(validateCustomExercise({ name: '   ', type: 'weight_reps' })).toEqual({ ok: false, code: 'name' });
    expect(validateCustomExercise({ name: 'A', type: 'weight_reps' })).toEqual({ ok: false, code: 'name' });
    expect(validateCustomExercise({ name: 'A'.repeat(61), type: 'weight_reps' })).toEqual({
      ok: false,
      code: 'name',
    });
  });

  test('Given the shortest and longest allowed names, when validating, then both are accepted', () => {
    expect(validateCustomExercise({ name: 'Ab', type: 'weight_reps' }).ok).toBe(true);
    expect(validateCustomExercise({ name: 'A'.repeat(60), type: 'weight_reps' }).ok).toBe(true);
  });

  test('Given an invalid type, when validating, then it fails with code type', () => {
    expect(validateCustomExercise({ name: 'Nordic Curl', type: 'not_a_type' })).toEqual({
      ok: false,
      code: 'type',
    });
  });

  test('Given a library name that differs only in case or whitespace, when validating, then it fails with code duplicate', () => {
    const library = ['Bench Press (Barbell)', 'Knebøy'];

    expect(
      validateCustomExercise({ name: '  bench press (barbell) ', type: 'weight_reps' }, library),
    ).toEqual({ ok: false, code: 'duplicate' });
    expect(
      validateCustomExercise({ name: 'BenchPress(Barbell)', type: 'weight_reps' }, library),
    ).toEqual({ ok: false, code: 'duplicate' });
    expect(validateCustomExercise({ name: 'KNEBØY', type: 'weight_reps' }, library)).toEqual({
      ok: false,
      code: 'duplicate',
    });
    expect(validateCustomExercise({ name: 'Knebøy Spiss', type: 'weight_reps' }, library).ok).toBe(true);
  });

  test('Given equipment none or empty strings, when validating, then bodyweight normalizes to null while cable is preserved', () => {
    expect(
      validateCustomExercise({ name: 'Push-Up Variant', type: 'reps_only', primaryMuscle: '  ', equipment: 'none' }),
    ).toEqual({
      ok: true,
      value: { name: 'Push-Up Variant', type: 'reps_only', primaryMuscle: null, equipment: null },
    });
    expect(
      validateCustomExercise({ name: 'Cable Fly Low', type: 'weight_reps', primaryMuscle: 'chest', equipment: 'cable' }),
    ).toEqual({
      ok: true,
      value: { name: 'Cable Fly Low', type: 'weight_reps', primaryMuscle: 'chest', equipment: 'cable' },
    });
  });

  test('Given the exported option constants, when reading them, then equipment and muscle options are available', () => {
    expect(EQUIPMENT_OPTIONS).toEqual([
      'barbell',
      'dumbbell',
      'cable',
      'machine',
      'resistance_band',
      'none',
      'other',
    ]);
    expect(MUSCLE_OPTIONS).toContain('chest');
    expect(MUSCLE_OPTIONS).toContain('quadriceps');
  });
});
