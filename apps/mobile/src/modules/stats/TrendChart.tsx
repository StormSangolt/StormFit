/** Line or bar chart for a trend series (volume, sets, duration or workouts per time bucket). */
import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type GestureResponderEvent, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polyline, Rect, Stop } from 'react-native-svg';

import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { Text } from '@/lib/ui';

import { computeYAxisTicks, findNearestPointIndex, layoutPoints } from './ProgressChart';

const HEIGHT = 180;
/** Room inside the plot so the dots at the edges are not cut off. */
const PAD = 10;
/** Minimum Y-axis column width; widens automatically for formatted tick labels with units. */
const MIN_Y_AXIS_WIDTH = 44;
const MAX_Y_AXIS_WIDTH = 84;
const MAX_X_LABELS = 6;
/** Room for one date below a point that is placed by its `x`. */
const X_LABEL_WIDTH = 52;
/** Share of each bar slot that the bar fills; the rest is the gap. */
const BAR_FILL = 0.65;

export interface TrendChartPoint {
  label: string;
  value: number;
  /** Line variant: where the point sits, e.g. a time. Give it to every point or to none; without it the spacing is even. */
  x?: number;
  /** Smoothed value at this point; drawn only when the chart gets `trendLabels`. */
  trend?: number;
}

interface TrendLabels {
  /** Legend names for the thin line of values and the bold trend line. */
  measured: string;
  trend: string;
  /** Text beside the value when a point is tapped, from the formatted trend value. */
  callout: (value: string) => string;
}

interface Props {
  points: readonly TrendChartPoint[];
  /** Precomputed average line value; defaults to the mean of the plotted values. */
  average?: number;
  /** Formats callout (and by default tick) values; defaults to a locale-aware number. */
  formatValue?: (value: number) => string;
  /** Optional compact formatter for Y-axis ticks; falls back to `formatValue`. */
  formatTick?: (value: number) => string;
  /** `bar` for totals per bucket (volume, sets, workouts): bars from zero. Defaults to `line`. */
  variant?: 'line' | 'bar';
  /**
   * Line variant only: makes each point's `trend` the bold line, with the values thin behind it, a legend
   * and no average line (#212). Trend values must lie within the range of the values, as an average does.
   */
  trendLabels?: TrendLabels;
}

function sanitize(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Top of the bar axis: a round number (1, 2 or 5 × 10^n) at or above the highest bar.
 * Whole-number data below 10 gets an even top, so the middle tick is never «0,5 økter».
 */
function barAxisTop(values: readonly number[]): number {
  const max = Math.max(0, ...values);
  if (max <= 0) return 2;
  if (max < 10 && values.every(Number.isInteger)) return Math.max(2, Math.ceil(max / 2) * 2);
  const magnitude = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((factor) => factor * magnitude >= max) ?? 10;
  return step * magnitude;
}

/** Picks at most `max` evenly distributed label indices, always including first and last. */
function pickLabelIndices(count: number, max = MAX_X_LABELS): number[] {
  if (count <= 0) return [];
  if (count <= max) return Array.from({ length: count }, (_, index) => index);
  const indices: number[] = [];
  for (let step = 0; step < max; step++) {
    const index = Math.round((step * (count - 1)) / (max - 1));
    if (indices[indices.length - 1] !== index) indices.push(index);
  }
  return indices;
}

/**
 * Labels for points placed by `x` (#322): under their own point, kept inside the plot, and left out where they would
 * overlap. The first and the last always win, unless they are too close; then the last one does.
 */
function placeLabels(laid: readonly { px: number }[], width: number): { index: number; left: number }[] {
  const place = (index: number) => ({
    index,
    left: Math.max(0, Math.min(width - X_LABEL_WIDTH, laid[index]!.px - X_LABEL_WIDTH / 2)),
  });
  if (laid.length === 0 || width < X_LABEL_WIDTH) return [];
  const last = place(laid.length - 1);
  const placed: { index: number; left: number }[] = [];
  for (let index = 0; index < laid.length - 1; index++) {
    const label = place(index);
    const free = (placed.at(-1)?.left ?? -X_LABEL_WIDTH) + X_LABEL_WIDTH;
    if (label.left >= free && label.left + X_LABEL_WIDTH <= last.left) placed.push(label);
  }
  return [...placed, last];
}

/**
 * Shared trend chart (#56): area/line or bar graph for a time series, with three Y
 * ticks, at most six X labels, a dashed average line (or a smoothed trend) and tap-to-inspect points.
 */
export function TrendChart({ points, average: averageProp, formatValue, formatTick, variant = 'line', trendLabels }: Props) {
  const { t, i18n } = useTranslation('stats');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const gradientId = `trend-area-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const [width, setWidth] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const number = useMemo(
    () => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }),
    [i18n.language],
  );
  const format = formatValue ?? ((value: number) => number.format(value));
  const formatYTick = formatTick ?? format;

  const visible = points.length >= 2;
  const datasetKey = useMemo(
    () => points.map((point) => `${point.label}\u0000${point.value}`).join('\u0001'),
    [points],
  );
  const [seenKey, setSeenKey] = useState(datasetKey);
  if (seenKey !== datasetKey) {
    setSeenKey(datasetKey);
    setSelectedIndex(null);
  }

  const values = useMemo(() => points.map((point) => sanitize(point.value)), [points]);
  const bars = variant === 'bar';
  const smoothed = trendLabels !== undefined && !bars;
  const lineTicks = computeYAxisTicks(values);
  // Bars always grow from zero, so their heights compare honestly.
  const barTop = barAxisTop(values);
  const [topTick, midTick, bottomTick] = bars ? [barTop, barTop / 2, 0] : lineTicks;
  const laid = useMemo(
    () =>
      layoutPoints(
        points.map((point, index) => ({ x: (bars ? undefined : point.x) ?? index, y: values[index] ?? 0 })),
        width,
        HEIGHT,
        [bottomTick, topTick],
      ),
    [points, values, width, bars, bottomTick, topTick],
  );

  const trendLaid = useMemo(
    () =>
      smoothed
        ? layoutPoints(
            points.map((point, index) => ({ x: point.x ?? index, y: sanitize(point.trend ?? point.value) })),
            width,
            HEIGHT,
            [bottomTick, topTick],
          )
        : laid,
    [smoothed, points, laid, width, bottomTick, topTick],
  );

  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const handleTouch = (e: GestureResponderEvent) => {
    if (laid.length === 0) return;
    const x = e.nativeEvent.locationX;
    const idx = bars
      ? Math.min(laid.length - 1, Math.max(0, Math.floor((x - PAD) / ((width - 2 * PAD) / laid.length))))
      : findNearestPointIndex(laid, x);
    if (idx >= 0) setSelectedIndex(idx);
  };

  if (!visible) {
    return (
      <View testID="trend-chart">
        <Text style={styles.empty} testID="trend-chart-empty">
          {t('trendChart.empty')}
        </Text>
      </View>
    );
  }

  const selectedPoint = selectedIndex !== null ? points[selectedIndex] : undefined;
  const selectedValue = selectedIndex !== null ? values[selectedIndex] : undefined;
  const selectedCoords = selectedIndex !== null ? laid[selectedIndex] : undefined;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const average = averageProp !== undefined && Number.isFinite(averageProp) ? averageProp : mean;
  const domainSpan = topTick - bottomTick || 1;
  const averageRawY = PAD + (1 - (average - bottomTick) / domainSpan) * (HEIGHT - 2 * PAD);
  const averageY = Math.max(PAD, Math.min(HEIGHT - PAD, averageRawY));

  const yTickLabels = [formatYTick(topTick), formatYTick(midTick), formatYTick(bottomTick)] as const;
  const maxTickChars = Math.max(...yTickLabels.map((label) => label.length));
  const yAxisWidth = Math.min(MAX_Y_AXIS_WIDTH, Math.max(MIN_Y_AXIS_WIDTH, maxTickChars * 7 + 4));

  // The bold line: the trend when there is one, otherwise the values themselves.
  const polylineStr = trendLaid.map((p) => `${p.px},${p.py}`).join(' ');
  const areaPath =
    trendLaid.length >= 2
      ? `M${trendLaid[0]!.px},${HEIGHT - PAD} ${trendLaid.map((p) => `L${p.px},${p.py}`).join(' ')} L${
          trendLaid[trendLaid.length - 1]!.px
        },${HEIGHT - PAD} Z`
      : '';
  const valueColor = smoothed ? colors.textMuted : colors.primary;
  const showAllDots = !bars && laid.length <= 14;
  const slot = laid.length > 0 ? (width - 2 * PAD) / laid.length : 0;
  const barWidth = Math.max(2, slot * BAR_FILL);
  // Bars sit in equal slots so the first and last are not half outside the plot.
  const barX = (index: number) => PAD + slot * index + (slot - barWidth) / 2;
  const labelIndices = pickLabelIndices(points.length);
  const placedLabels = !bars && points[0]?.x !== undefined ? placeLabels(laid, width) : null;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('trendChart.a11y', {
        from: points[0]!.label,
        to: points[points.length - 1]!.label,
        count: points.length,
      })}
      testID="trend-chart"
    >
      <View style={styles.calloutRow}>
        {selectedPoint !== undefined && selectedValue !== undefined ? (
          <View style={styles.calloutBadge} testID="trend-chart-callout">
            <Text style={styles.calloutValue}>{format(selectedValue)}</Text>
            {smoothed ? (
              <Text style={styles.calloutLabel}>
                {trendLabels.callout(format(sanitize(selectedPoint.trend ?? selectedPoint.value)))}
              </Text>
            ) : null}
            <Text style={styles.calloutLabel}>{selectedPoint.label}</Text>
          </View>
        ) : (
          <Text style={styles.hintText}>{t('chart.tapHint')}</Text>
        )}
      </View>

      <View style={styles.row}>
        <View style={[styles.yAxis, { width: yAxisWidth }]}>
          {yTickLabels.map((label, index) => (
            <Text key={index} style={styles.axisText} testID="trend-chart-y-tick" numberOfLines={1}>
              {label}
            </Text>
          ))}
        </View>
        <View
          style={styles.plot}
          testID="trend-chart-plot"
          onLayout={onLayout}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={handleTouch}
          onResponderMove={handleTouch}
        >
          {width > 0 ? (
            <Svg width={width} height={HEIGHT}>
              <Defs>
                <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={colors.primary} stopOpacity="0.16" />
                  <Stop offset="1" stopColor={colors.primary} stopOpacity="0.0" />
                </LinearGradient>
              </Defs>
              {[PAD, HEIGHT / 2, HEIGHT - PAD].map((y) => (
                <Line key={y} x1={0} x2={width} y1={y} y2={y} stroke={colors.border} strokeWidth={1} strokeOpacity={0.6} />
              ))}
              {!bars && areaPath ? <Path testID="trend-chart-area" d={areaPath} fill={`url(#${gradientId})`} /> : null}
              {bars
                ? laid.map((p, i) => (
                    <Rect
                      key={i}
                      testID="trend-chart-bar"
                      x={barX(i)}
                      y={p.py}
                      width={barWidth}
                      height={Math.max(0, HEIGHT - PAD - p.py)}
                      rx={Math.min(3, barWidth / 2)}
                      fill={colors.primary}
                      fillOpacity={selectedIndex === null || selectedIndex === i ? 1 : 0.45}
                    />
                  ))
                : null}
              {smoothed ? (
                <Polyline
                  testID="trend-chart-values"
                  points={laid.map((p) => `${p.px},${p.py}`).join(' ')}
                  fill="none"
                  stroke={valueColor}
                  strokeWidth={1}
                  strokeOpacity={0.6}
                  strokeLinejoin="round"
                />
              ) : (
                <Line
                  testID="trend-chart-average"
                  x1={PAD}
                  x2={width - PAD}
                  y1={averageY}
                  y2={averageY}
                  stroke={colors.textMuted}
                  strokeWidth={1}
                  strokeDasharray="4,4"
                  strokeOpacity={0.8}
                />
              )}
              {!bars ? (
                <Polyline
                  testID="trend-chart-line"
                  points={polylineStr}
                  fill="none"
                  stroke={colors.primary}
                  strokeWidth={2.5}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              ) : null}
              {showAllDots
                ? laid.map((p, i) => (
                    <Circle
                      key={i}
                      cx={p.px}
                      cy={p.py}
                      r={selectedIndex === i ? 5 : smoothed ? 2 : 3}
                      fill={valueColor}
                      stroke={selectedIndex === i ? colors.surface : 'none'}
                      strokeWidth={selectedIndex === i ? 2 : 0}
                    />
                  ))
                : null}
              {selectedCoords && !bars ? (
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
                      fill={valueColor}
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
      <View style={[styles.xAxis, { marginLeft: yAxisWidth + 8 }]}>
        {placedLabels
          ? placedLabels.map(({ index, left }) => (
              <Text
                key={index}
                style={[
                  styles.axisText,
                  styles.placedLabel,
                  { left, textAlign: left === 0 ? 'left' : left >= width - X_LABEL_WIDTH ? 'right' : 'center' },
                ]}
                testID="trend-chart-x-label"
                numberOfLines={1}
              >
                {points[index]!.label}
              </Text>
            ))
          : labelIndices.map((index) => (
              <Text key={index} style={styles.axisText} testID="trend-chart-x-label" numberOfLines={1}>
                {points[index]!.label}
              </Text>
            ))}
      </View>
      {smoothed ? (
        <View style={styles.legend} testID="trend-chart-legend">
          <View style={[styles.legendLine, { height: 1, backgroundColor: valueColor }]} />
          <Text style={styles.axisText}>{trendLabels.measured}</Text>
          <View style={[styles.legendLine, styles.legendTrend]} />
          <Text style={styles.axisText}>{trendLabels.trend}</Text>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    empty: {
      color: colors.textMuted,
      textAlign: 'center',
      paddingVertical: 24,
      fontSize: 13,
    },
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
      borderRadius: radius.sm,
      backgroundColor: colors.primarySoft,
    },
    calloutValue: { fontSize: 14, fontWeight: '700', color: colors.primary, fontVariant: ['tabular-nums'] },
    calloutLabel: { fontSize: 12, fontWeight: '500', color: colors.textMuted },
    hintText: { fontSize: 12, color: colors.textMuted },
    row: { flexDirection: 'row', gap: 8 },
    yAxis: {
      height: HEIGHT,
      justifyContent: 'space-between',
      paddingVertical: 4,
    },
    plot: { flex: 1, height: HEIGHT },
    xAxis: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: 6,
      minHeight: 16,
    },
    placedLabel: { position: 'absolute', width: X_LABEL_WIDTH },
    legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10 },
    legendLine: { width: 14 },
    legendTrend: { height: 3, borderRadius: 2, backgroundColor: colors.primary, marginLeft: 10 },
    axisText: { fontSize: 11, color: colors.textMuted, fontVariant: ['tabular-nums'] },
  });
