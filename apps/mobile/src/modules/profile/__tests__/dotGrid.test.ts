import { buildDotPaths, wrapFlags } from '../dotGrid';

describe('dot grid paths', () => {
  test('Given a 2x3 matrix with two trained dots, when building paths, then trained and rest hold 2 and 4 circles and the size is exact', () => {
    const paths = buildDotPaths(
      [
        [true, false, false],
        [false, false, true],
      ],
      4,
      2,
    );
    expect(paths.width).toBe(3 * 6 - 2);
    expect(paths.height).toBe(2 * 6 - 2);
    expect(paths.trained.match(/M/g)).toHaveLength(2);
    expect(paths.rest.match(/M/g)).toHaveLength(4);
  });

  test('Given 31 flags, when wrapping into 7 columns, then there are 5 rows and the last holds 3', () => {
    const rows = wrapFlags(Array<boolean>(31).fill(false), 7);
    expect(rows).toHaveLength(5);
    expect(rows[4]).toHaveLength(3);
  });

  test('Given a 7x53 multi-year matrix with circular dots (#192), when building paths, then dimensions preserve explicit gaps and all dots are emitted', () => {
    const matrix = Array.from({ length: 7 }, (_, r) =>
      Array.from({ length: 53 }, (_, c) => r === 0 && c === 0),
    );
    const paths = buildDotPaths(matrix, 4, 2);
    expect(paths.width).toBe(53 * 6 - 2);
    expect(paths.height).toBe(7 * 6 - 2);
    expect(paths.trained.match(/M/g)).toHaveLength(1);
    expect(paths.rest.match(/M/g)).toHaveLength(7 * 53 - 1);
  });
});
