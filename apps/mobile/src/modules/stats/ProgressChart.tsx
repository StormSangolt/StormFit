/** Line chart of one exercise's progress over a chart period, with the pure axis and period helpers it uses. */
import { useMemo, useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polyline, Stop } from 'react-native-svg';

import { type ThemeColors, useTheme } from '@/lib/theme';
import { Text } from '@/lib/ui';

const HEIGHT = 180;
/** Room inside the plot so the dots at the edges are not cut off. */
const PAD = 10;
/** Fixed, so the dates below line up with the plot whatever the labels say. */
const Y_AXIS_WIDTH = 44;

export type ChartPeriod = '3m' | '1y' | 'all';

export interface ChartPoint {
  x: number;
  y: number;
  /** Formatted value shown when the user taps this point (e.g. "121 kg"). */
  valueLabel?: string;
  /** Formatted date shown when the user taps this point (e.g. "3. des. 26"). */
  dateLabel?: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Filters chronologically sorted points to the requested lookback period relative to `now`. */
export function filterByChartPeriod<T extends { startedAt: Date }>(
  points: readonly T[],
  period: ChartPeriod,
  now: Date,
): T[] {
  if (period === 'all') return [...points];
  const days = period === '3m' ? 92 : 366;
  const cutoff = now.getTime() - days * DAY_MS;
  return points.filter((p) => p.startedAt.getTime() >= cutoff);
}

/**
 * Computes three calm, evenly spaced Y-axis ticks (top, middle, bottom) for `values`.
 * When all values are equal, creates a small symmetric band so top and bottom never duplicate.
 */
export function computeYAxisTicks(values: readonly number[]): [number, number, number] {
  if (values.length === 0) return [100, 50, 0];
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    const pad = Math.max(2.5, Math.round(min * 0.05 * 2) / 2);
    min = Math.max(0, min - pad);
    max = max + pad;
  }
  const mid = (min + max) / 2;
  const round1 = (v: number) => Math.round(v * 10) / 10;
  return [round1(max), round1(mid), round1(min)];
}

/** Maps points (any units) into a `width` × `height` box: oldest left, highest top. Pure, for tests. */
export function layoutPoints(
  points: readonly ChartPoint[],
  width: number,
  height: number,
  yDomain?: readonly [number, number],
): { px: number; py: number }[] {
  if (points.length === 0) return [];
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = yDomain ? yDomain[0] : Math.min(...ys);
  const maxY = yDomain ? yDomain[1] : Math.max(...ys);
  const spanX = maxX - minX || 1;
  const spanY = maxY - minY || 1;
  return points.map((p) => ({
    px: PAD + (maxX === minX ? (width - 2 * PAD) / 2 : ((p.x - minX) / spanX) * (width - 2 * PAD)),
    py: PAD + (maxY === minY ? (height - 2 * PAD) / 2 : (1 - (p.y - minY) / spanY) * (height - 2 * PAD)),
  }));
}

/** Finds the index of the plotted point closest horizontally to `touchX`. Pure, for tests. */
export function findNearestPointIndex(laid: readonly { px: number; py: number }[], touchX: number): number {
  if (laid.length === 0) return -1;
  let bestIndex = 0;
  let bestDist = Math.abs(laid[0]!.px - touchX);
  for (let i = 1; i < laid.length; i++) {
    const dist = Math.abs(laid[i]!.px - touchX);
    if (dist < bestDist) {
      bestDist = dist;
      bestIndex = i;
    }
  }
  return bestIndex;
}

interface Props {
  points: readonly ChartPoint[];
  /** Formatted labels for top, middle, bottom Y-axis ticks (3 calm ticks). */
  topLabel: string;
  midLabel?: string;
  bottomLabel: string;
  /** Optional explicit Y domain [minY, maxY] matching topLabel/bottomLabel. */
  yDomain?: readonly [number, number];
  /** Labels for the first, optional middle, and last date on the X-axis. */
  startLabel: string;
  midDateLabel?: string;
  endLabel: string;
  /** Hint shown above the chart when no point is selected yet. */
  tapHint?: string;
  accessibilityLabel: string;
}

/**
 * A calm, interactive line graph (#57): smooth stroke with subtle area fill,
 * few axis labels, and tap/scrub inspection showing the exact value and date.
 */
export function ProgressChart({
  points,
  topLabel,
  midLabel,
  bottomLabel,
  yDomain,
  startLabel,
  midDateLabel,
  endLabel,
  tapHint,
  accessibilityLabel,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [width, setWidth] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  // Clear selection whenever the plotted dataset changes (e.g. metric or period switch).
  const datasetKey = `${points.length}:${points[0]?.x ?? ''}:${points[points.length - 1]?.y ?? ''}`;
  const [seenKey, setSeenKey] = useState(datasetKey);
  if (seenKey !== datasetKey) {
    setSeenKey(datasetKey);
    setSelectedIndex(null);
  }

  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const laid = useMemo(() => layoutPoints(points, width, HEIGHT, yDomain), [points, width, yDomain]);

  const handleTouch = (e: GestureResponderEvent) => {
    if (laid.length === 0) return;
    const x = e.nativeEvent.locationX;
    const idx = findNearestPointIndex(laid, x);
    if (idx >= 0) setSelectedIndex(idx);
  };

  const selectedPoint = selectedIndex !== null ? points[selectedIndex] : undefined;
  const selectedCoords = selectedIndex !== null ? laid[selectedIndex] : undefined;

  const polylineStr = laid.map((p) => `${p.px},${p.py}`).join(' ');
  const areaPath =
    laid.length >= 2
      ? `M${laid[0]!.px},${HEIGHT - PAD} ${laid.map((p) => `L${p.px},${p.py}`).join(' ')} L${laid[laid.length - 1]!.px},${HEIGHT - PAD} Z`
      : '';
  const showAllDots = laid.length <= 14;

  return (
    <View accessible accessibilityRole="image" accessibilityLabel={accessibilityLabel} testID="progress-chart">
      <View style={styles.calloutRow}>
        {selectedPoint?.valueLabel ? (
          <View style={styles.calloutBadge} testID="progress-chart-callout">
            <Text style={styles.calloutValue}>{selectedPoint.valueLabel}</Text>
            {selectedPoint.dateLabel ? <Text style={styles.calloutDate}>{selectedPoint.dateLabel}</Text> : null}
          </View>
        ) : tapHint ? (
          <Text style={styles.hintText}>{tapHint}</Text>
        ) : null}
      </View>

      <View style={styles.row}>
        <View style={styles.yAxis}>
          <Text style={styles.axisText} numberOfLines={1}>
            {topLabel}
          </Text>
          {midLabel ? (
            <Text style={styles.axisText} numberOfLines={1}>
              {midLabel}
            </Text>
          ) : null}
          <Text style={styles.axisText} numberOfLines={1}>
            {bottomLabel}
          </Text>
        </View>
        <View
          style={styles.plot}
          testID="progress-chart-plot"
          onLayout={onLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={handleTouch}
          onResponderMove={handleTouch}
        >
          {width > 0 ? (
            <Svg width={width} height={HEIGHT}>
              <Defs>
                <LinearGradient id="progressAreaFill" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={colors.primary} stopOpacity="0.16" />
                  <Stop offset="1" stopColor={colors.primary} stopOpacity="0.0" />
                </LinearGradient>
              </Defs>
              {[PAD, HEIGHT / 2, HEIGHT - PAD].map((y) => (
                <Line key={y} x1={0} x2={width} y1={y} y2={y} stroke={colors.border} strokeWidth={1} strokeOpacity={0.6} />
              ))}
              {areaPath ? <Path d={areaPath} fill="url(#progressAreaFill)" /> : null}
              <Polyline
                points={polylineStr}
                fill="none"
                stroke={colors.primary}
                strokeWidth={2.5}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {showAllDots
                ? laid.map((p, i) => (
                    <Circle
                      key={i}
                      cx={p.px}
                      cy={p.py}
                      r={selectedIndex === i ? 5 : 3}
                      fill={colors.primary}
                      stroke={selectedIndex === i ? colors.surface : 'none'}
                      strokeWidth={selectedIndex === i ? 2 : 0}
                    />
                  ))
                : null}
              {selectedCoords ? (
                <>
                  <Line
                    x1={selectedCoords.px}
                    x2={selectedCoords.px}
                    y1={PAD}
                    y2={HEIGHT - PAD}
                    stroke={colors.primary}
                    strokeWidth={1}
                    strokeDasharray="3,3"
                    strokeOpacity={0.65}
                  />
                  {!showAllDots ? (
                    <Circle
                      cx={selectedCoords.px}
                      cy={selectedCoords.py}
                      r={5}
                      fill={colors.primary}
                      stroke={colors.surface}
                      strokeWidth={2}
                    />
                  ) : null}
                </>
              ) : null}
            </Svg>
          ) : null}
        </View>
      </View>
      <View style={styles.xAxis}>
        <Text style={styles.axisText}>{startLabel}</Text>
        {midDateLabel ? <Text style={styles.axisText}>{midDateLabel}</Text> : null}
        <Text style={styles.axisText}>{endLabel}</Text>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    calloutRow: {
      minHeight: 26,
      justifyContent: 'center',
      marginBottom: 4,
    },
    calloutBadge: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 8,
      alignSelf: 'flex-start',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: colors.primarySoft,
    },
    calloutValue: { fontSize: 14, fontWeight: '700', color: colors.primary, fontVariant: ['tabular-nums'] },
    calloutDate: { fontSize: 12, fontWeight: '500', color: colors.textMuted },
    hintText: { fontSize: 12, color: colors.textMuted },
    row: { flexDirection: 'row', gap: 8 },
    yAxis: {
      width: Y_AXIS_WIDTH,
      height: HEIGHT,
      justifyContent: 'space-between',
      paddingVertical: 4,
    },
    plot: { flex: 1, height: HEIGHT },
    xAxis: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 6,
      marginLeft: Y_AXIS_WIDTH + 8,
    },
    axisText: { fontSize: 11, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  });
