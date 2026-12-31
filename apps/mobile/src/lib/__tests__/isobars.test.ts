import { isobarPaths, windFor, windForSets, windStepForSets } from '../isobars';

const lines = (path: string) => path.split('M').length - 1;

describe('weather map', () => {
  test('Given more workouts in a week, then it blows harder, up to a full storm', () => {
    expect([0, 1, 2, 5, 9].map(windFor)).toEqual([0, 0.2, 0.4, 1, 1]);
  });

  test('Given sets are ticked in a workout, then the wind picks up in whole steps to a storm with the last one', () => {
    expect([0, 1, 2, 5, 9, 10, 12].map((done) => windForSets(done, 10))).toEqual([0, 0, 0.2, 0.4, 0.8, 1, 1]);
    expect(windForSets(0, 0)).toBe(0);
  });

  test('Given a finished workout, then every fifth working set is one step up the scale', () => {
    expect([0, 1, 5, 6, 20, 21, 60].map(windStepForSets)).toEqual([0, 1, 1, 2, 4, 5, 5]);
  });

  test('Given more wind, then the map has more lines', () => {
    const count = (wind: number) => lines(isobarPaths(wind).thin) + lines(isobarPaths(wind).heavy);
    expect(count(0)).toBeGreaterThan(5);
    expect(count(1)).toBeGreaterThan(count(0));
  });

  test('Given any wind, then the paths are valid and small enough to draw fast', () => {
    for (const workouts of [0, 1, 2, 3, 4, 5]) {
      const { thin, heavy } = isobarPaths(windFor(workouts));
      for (const path of [thin, heavy]) {
        expect(path).toMatch(/^(M[\d. -]+([QL][\d. -]+)+)+$/);
        expect(path).not.toMatch(/NaN|Infinity/);
      }
      expect(thin.length + heavy.length).toBeLessThan(120_000);
    }
  });

  test('Given the same wind, then the map is worked out once', () => {
    expect(isobarPaths(0.4)).toBe(isobarPaths(0.4));
  });
});
