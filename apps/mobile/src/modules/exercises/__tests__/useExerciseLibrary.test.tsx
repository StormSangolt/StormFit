import { renderHook } from '@testing-library/react-native';

import { exercises } from '@/db/schema';
import { useExerciseLibrarySeed } from '@/modules/exercises';
import { createTestDb } from '@/test/createTestDb';

import { BUNDLED_EXERCISES } from '../bundledExercises';

describe('useExerciseLibrarySeed', () => {
  it('Given no local hevy-exercises.json, when the hook runs, then it seeds the neutral starter list cleanly', async () => {
    const db = await createTestDb();
    const { result } = await renderHook(() => useExerciseLibrarySeed(db, true));

    expect(result.current).toEqual({ ready: true, error: null });
    expect(db.select().from(exercises).all()).toHaveLength(BUNDLED_EXERCISES.length);
  });
});
