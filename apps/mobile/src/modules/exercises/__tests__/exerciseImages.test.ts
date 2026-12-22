import { getExerciseImage } from '../exerciseImages';

const PULL_UP = '1B2B1E7C';
const PULL_UP_BAND = '56808FD2';

test('Given «Pull Up (Band)», when its image is looked up, then it is the Pull Up image (#142)', () => {
  expect(getExerciseImage(PULL_UP_BAND)).not.toBeNull();
  expect(getExerciseImage(PULL_UP_BAND)).toBe(getExerciseImage(PULL_UP));
});
