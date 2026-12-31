import { isobarPaths, windFor } from '../isobars';

const lines = (path: string) => path.split('M').length - 1;

describe('weather map', () => {
  test('Given more workouts in a week, then it blows harder, up to a full storm', () => {
    expect([0, 1, 2, 5, 9].map(windFor)).toEqual([0, 0.2, 0.4, 1, 1]);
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
