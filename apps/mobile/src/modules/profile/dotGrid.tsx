import { memo, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** One circle as a closed SVG path (two arcs), centred on (cx, cy). */
function circlePath(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
}

export interface DotGridPaths {
  width: number;
  height: number;
  trained: string;
  rest: string;
}

/**
 * Lays dots out on a grid and returns two SVG path strings (trained and rest).
 * `flags` is row-major with `cols` columns when `byColumn` is false (wrapping, like text),
 * or `rows[r][c]` when passed as a matrix.
 */
export function buildDotPaths(rows: readonly (readonly boolean[])[], size: number, gap: number): DotGridPaths {
  const r = size / 2;
  const step = size + gap;
  const cols = rows.reduce((max, row) => Math.max(max, row.length), 0);
  let trained = '';
  let rest = '';
  rows.forEach((row, y) => {
    row.forEach((on, x) => {
      const d = circlePath(x * step + r, y * step + r, r);
      if (on) trained += d;
      else rest += d;
    });
  });
  return {
    width: Math.max(0, cols * step - gap),
    height: Math.max(0, rows.length * step - gap),
    trained,
    rest,
  };
}

/** Splits a flat list of flags into rows of `cols` for wrapping layouts. */
export function wrapFlags(flags: readonly boolean[], cols: number): boolean[][] {
  const rows: boolean[][] = [];
  for (let i = 0; i < flags.length; i += cols) rows.push(flags.slice(i, i + cols));
  return rows;
}

interface DotGridProps {
  rows: readonly (readonly boolean[])[];
  size: number;
  gap: number;
  trainedColor: string;
  restColor: string;
  restOpacity: number;
}

/** Draws a whole dot grid as two SVG paths instead of hundreds of native Views. */
export const DotGrid = memo(function DotGrid({ rows, size, gap, trainedColor, restColor, restOpacity }: DotGridProps) {
  const paths = useMemo(() => buildDotPaths(rows, size, gap), [rows, size, gap]);
  if (paths.width === 0) return <View />;
  return (
    <Svg
      width="100%"
      // A hair of room around, or rounding cuts the outer dots flat.
      viewBox={`-0.4 -0.4 ${paths.width + 0.8} ${paths.height + 0.8}`}
      style={{ aspectRatio: paths.width / paths.height }}
    >
      <Path d={paths.rest} fill={restColor} fillOpacity={restOpacity} />
      <Path d={paths.trained} fill={trainedColor} />
    </Svg>
  );
});
