/** The weather map's sign for wind: more and heavier feathers mean more wind. Decorative; say the name next to it. */
import { memo } from 'react';
import Svg, { Circle, G, Path } from 'react-native-svg';

import type { WindStep } from '@/lib/isobars';

const STROKE = 2.4;
const FOOT = { x: 6, y: 24 };
const HEAD = { x: 23, y: 7 };

const along = (t: number) => ({ x: HEAD.x + (FOOT.x - HEAD.x) * t, y: HEAD.y + (FOOT.y - HEAD.y) * t });

function feather(t: number, length: number): string {
  const { x, y } = along(t);
  return `M${x} ${y}l${-length * 0.35} ${-length}`;
}

function pennant(t: number): string {
  const from = along(t);
  const to = along(t + 0.26);
  return `M${from.x} ${from.y}L${from.x - 3} ${from.y - 8.5}L${to.x} ${to.y}Z`;
}

/** Lines and filled pennants for each step, as on a real map: half feather, feather, pennant. */
const SIGNS: Record<Exclude<WindStep, 0>, { lines: string; fills: string }> = {
  1: { lines: feather(0.18, 4.5), fills: '' },
  2: { lines: feather(0, 8.5), fills: '' },
  3: { lines: feather(0, 8.5) + feather(0.2, 8.5) + feather(0.4, 4.5), fills: '' },
  4: { lines: feather(0.42, 8.5), fills: pennant(0) },
  5: { lines: feather(0.7, 8.5), fills: pennant(0) + pennant(0.32) },
};

interface Props {
  step: WindStep;
  color: string;
  size?: number;
}

/** The drawing alone, on a 30 unit grid, for use inside another `Svg`. */
export function WindBarbSign({ step, color }: Omit<Props, 'size'>) {
  if (step === 0) {
    return (
      <G>
        <Circle cx={15} cy={15} r={3} fill={color} />
        <Circle cx={15} cy={15} r={8.5} stroke={color} strokeWidth={STROKE} fill="none" />
      </G>
    );
  }
  const { lines, fills } = SIGNS[step];
  return (
    <G>
      <Path d={`M${FOOT.x} ${FOOT.y}L${HEAD.x} ${HEAD.y}${lines}`} stroke={color} strokeWidth={STROKE} strokeLinecap="round" fill="none" />
      {fills ? <Path d={fills} fill={color} /> : null}
      <Circle cx={FOOT.x} cy={FOOT.y} r={2.8} fill={color} />
    </G>
  );
}

export const WindBarb = memo(function WindBarb({ step, color, size = 30 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 30 30" accessible={false}>
      <WindBarbSign step={step} color={color} />
    </Svg>
  );
});
