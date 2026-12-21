/** A small line of an exercise's latest values for a row in the Øvelser list (#123); decorative, the row reads it out. */
import { View } from 'react-native';
import Svg, { Circle, Polyline } from 'react-native-svg';

import { useTheme } from '@/lib/theme';

const WIDTH = 56;
const HEIGHT = 22;
/** Room so the line and the end dot are not cut off. */
const PAD = 3;

/** Pure: values (oldest first) as SVG points in a `width` × `height` box, highest at the top. */
export function sparklinePoints(
  values: readonly number[],
  width = WIDTH,
  height = HEIGHT,
  pad = PAD,
): { x: number; y: number }[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const stepX = values.length > 1 ? (width - 2 * pad) / (values.length - 1) : 0;
  const round = (v: number) => Math.round(v * 10) / 10;
  return values.map((v, i) => ({
    x: round(pad + i * stepX),
    // A flat series sits in the middle.
    y: round(max === min ? height / 2 : pad + (1 - (v - min) / (max - min)) * (height - 2 * pad)),
  }));
}

export function SparklineView({ values, testID }: { values: readonly number[]; testID?: string }) {
  const { colors } = useTheme();
  const points = sparklinePoints(values);
  const last = points[points.length - 1];
  if (!last) return null;
  return (
    <View testID={testID} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={WIDTH} height={HEIGHT}>
        <Polyline
          points={points.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={colors.primary}
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Circle cx={last.x} cy={last.y} r={2} fill={colors.primary} />
      </Svg>
    </View>
  );
}
