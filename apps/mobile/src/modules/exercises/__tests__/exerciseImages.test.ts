import { getExerciseImage } from '../exerciseImages';

const PULL_UP = '1B2B1E7C';
const PULL_UP_BAND = '56808FD2';

test('Given «Pull Up (Band)», when its image is looked up, then it is the Pull Up image (#142)', () => {
  expect(getExerciseImage(PULL_UP_BAND)).not.toBeNull();
  expect(getExerciseImage(PULL_UP_BAND)).toBe(getExerciseImage(PULL_UP));
});

test.each([
  ['Ring Pull Up', '5F09F0FC', 'Pull Up', PULL_UP],
  ['Ring Dips', '51A0EDAA', 'Triceps Dip', '28BB4A95'],
  ['Ring Push Up', 'AEA56BDC', 'Push Up', '392887AA'],
])('Given «%s», when its image is looked up, then it is the %s image (#162)', (_name, ringId, _baseName, baseId) => {
  expect(getExerciseImage(ringId)).not.toBeNull();
  expect(getExerciseImage(ringId)).toBe(getExerciseImage(baseId));
});
