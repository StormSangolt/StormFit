import { exercises } from '@/db/schema';
import {
  EMPTY_EXERCISE_ARTWORK,
  exerciseArtworkColumns,
  toExerciseArtwork,
  withExerciseArtwork,
} from '@/modules/exercises';

describe('#345 shared exercise artwork mapping', () => {
  it('Given a joined exercise row with flat artwork columns, when mapped with withExerciseArtwork, then it moves those fields under artwork and preserves the other properties', () => {
    const row = {
      id: 'row-1',
      name: 'Bench Press (Barbell)',
      hevyTemplateId: '79D0BB3A',
      primaryMuscles: ['chest'],
      secondaryMuscles: ['shoulders', 'triceps'],
      equipment: 'barbell',
    };

    const mapped = withExerciseArtwork(row);

    expect(mapped).toEqual({
      id: 'row-1',
      name: 'Bench Press (Barbell)',
      artwork: {
        hevyTemplateId: '79D0BB3A',
        primaryMuscles: ['chest'],
        secondaryMuscles: ['shoulders', 'triceps'],
        equipment: 'barbell',
      },
    });
    expect('hevyTemplateId' in mapped).toBe(false);
    expect('primaryMuscles' in mapped).toBe(false);
    expect('secondaryMuscles' in mapped).toBe(false);
    expect('equipment' in mapped).toBe(false);
  });

  it('Given an exercise row with missing template and equipment, when mapped with toExerciseArtwork, then nulls and muscle arrays are kept intact', () => {
    const artwork = toExerciseArtwork({
      hevyTemplateId: null,
      primaryMuscles: ['quadriceps'],
      secondaryMuscles: [],
      equipment: null,
    });

    expect(artwork).toEqual({
      hevyTemplateId: null,
      primaryMuscles: ['quadriceps'],
      secondaryMuscles: [],
      equipment: null,
    });
  });

  it('Given the shared column selection and empty artwork fallback, then all four artwork columns are projected from exercises', () => {
    expect(exerciseArtworkColumns).toEqual({
      hevyTemplateId: exercises.hevyTemplateId,
      primaryMuscles: exercises.primaryMuscles,
      secondaryMuscles: exercises.secondaryMuscles,
      equipment: exercises.equipment,
    });
    expect(EMPTY_EXERCISE_ARTWORK).toEqual({
      hevyTemplateId: null,
      primaryMuscles: [],
      secondaryMuscles: [],
      equipment: null,
    });
  });
});
