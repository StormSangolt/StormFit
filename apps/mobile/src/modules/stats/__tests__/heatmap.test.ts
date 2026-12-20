import { heatmapLevels } from '@/modules/stats';

describe('Heatmap levels (#306)', () => {
  test('Given muscle counts, when mapping to heatmap levels, then the highest gets 4 and the rest are spread evenly between 1 and 4', () => {
    const levels = heatmapLevels({ chest: 8, lats: 6, triceps: 4, quadriceps: 2 });

    expect(levels).toEqual({ chest: 4, lats: 3, triceps: 2, quadriceps: 1 });
  });

  test('Given empty counts, when mapping to heatmap levels, then an empty object is returned', () => {
    expect(heatmapLevels({})).toEqual({});
  });

  test('Given only one muscle with sets, when mapping to heatmap levels, then it gets level 4', () => {
    expect(heatmapLevels({ chest: 3 })).toEqual({ chest: 4 });
  });

  test('Given a muscle with 0.5 sets (secondary only), when mapping to heatmap levels, then it gets at least level 1', () => {
    expect(heatmapLevels({ chest: 3, triceps: 0.5 })).toEqual({ chest: 4, triceps: 1 });
  });

  test('Given a muscle with zero sets alongside others, when mapping to heatmap levels, then it gets level 0', () => {
    expect(heatmapLevels({ chest: 4, calves: 0 })).toEqual({ chest: 4, calves: 0 });
  });

  test('Given all-zero counts, ties at max, or non-finite values, when mapping to heatmap levels, then zero keys stay 0 and finite positives clamp to 1..4', () => {
    expect(heatmapLevels({ chest: 0, calves: 0 })).toEqual({ chest: 0, calves: 0 });
    expect(heatmapLevels({ chest: 8, lats: 8 })).toEqual({ chest: 4, lats: 4 });
    expect(heatmapLevels({ chest: 4, biceps: Number.POSITIVE_INFINITY, triceps: -2, calves: 1e-300 })).toEqual({
      chest: 4,
      biceps: 0,
      triceps: 0,
      calves: 1,
    });
  });
});
