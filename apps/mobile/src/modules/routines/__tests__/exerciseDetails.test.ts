import { exercises } from '@/db/schema';
import { getExerciseDetails } from '@/modules/routines';
import { createTestDb } from '@/test/createTestDb';

const ROW = 'f0000000-0000-4000-8000-000000000002';

describe('routine exercises carry their picture data', () => {
  it('Given an exercise with muscles and equipment, when the editor looks up a picked exercise, then it gets the name and picture data', async () => {
    const db = await createTestDb();
    db.insert(exercises)
      .values({ id: ROW, name: 'Seated Row (Machine)', type: 'weight_reps', primaryMuscles: ['lats'], secondaryMuscles: ['biceps'], equipment: 'machine' })
      .run();

    expect(getExerciseDetails(db, [ROW]).get(ROW)).toEqual({
      name: 'Seated Row (Machine)',
      artwork: { hevyTemplateId: null, primaryMuscles: ['lats'], secondaryMuscles: ['biceps'], equipment: 'machine' },
    });
  });
});
