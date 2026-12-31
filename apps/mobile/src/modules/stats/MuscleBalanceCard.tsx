/** Radar card for muscle balance by region, this period against the previous, plus push/pull ratios. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';
import Svg, { Line, Polygon, Text as SvgText } from 'react-native-svg';

import { fonts } from '@/lib/fonts';
import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { Text } from '@/lib/ui';

import { BALANCE_REGIONS, type BalanceRegion } from './muscleBalance';

/** Sets per muscle group for one period (six values: chest, back, legs, shoulders, arms, core). */
export type MuscleBalanceValues = Readonly<Record<BalanceRegion, number>>;

/** Upper/lower and push/pull splits as percentages (0–100). */
export interface MuscleBalanceRatios {
  upperPct: number;
  lowerPct: number;
  pushPct: number;
  pullPct: number;
}

interface Props {
  /** Ready set totals per group for the selected period. */
  current: MuscleBalanceValues;
  /** Ready set totals per group for the previous period. */
  previous: MuscleBalanceValues;
  /** Ready ratios for upper/lower and push/pull. */
  ratios: MuscleBalanceRatios;
}

const VIEW_WIDTH = 280;
const VIEW_HEIGHT = 240;
const CENTER_X = VIEW_WIDTH / 2;
const CENTER_Y = 118;
const RADAR_RADIUS = 76;
const GRID_LEVELS = [1 / 3, 2 / 3, 1] as const;
const LABEL_OFFSET = 14;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function safeValue(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function axisAngle(index: number): number {
  return -Math.PI / 2 + (index * 2 * Math.PI) / BALANCE_REGIONS.length;
}

function pointAt(index: number, distance: number): { x: number; y: number } {
  const angle = axisAngle(index);
  return {
    x: round2(CENTER_X + distance * Math.cos(angle)),
    y: round2(CENTER_Y + distance * Math.sin(angle)),
  };
}

/** Maps six values to radar vertices, scaled so the largest value across periods reaches the rim. */
function polygonPoints(values: readonly number[], maxValue: number): string {
  return values
    .map((value, index) => {
      const distance = maxValue > 0 ? (Math.min(safeValue(value), maxValue) / maxValue) * RADAR_RADIUS : 0;
      const point = pointAt(index, distance);
      return `${point.x},${point.y}`;
    })
    .join(' ');
}

function gridPoints(level: number): string {
  return BALANCE_REGIONS.map((_, index) => {
    const point = pointAt(index, RADAR_RADIUS * level);
    return `${point.x},${point.y}`;
  }).join(' ');
}

function labelLayout(index: number): { x: number; y: number; textAnchor: 'start' | 'middle' | 'end' } {
  const angle = axisAngle(index);
  const distance = RADAR_RADIUS + LABEL_OFFSET;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const textAnchor = Math.abs(cos) < 0.1 ? 'middle' : cos > 0 ? 'start' : 'end';
  const baseline = Math.abs(cos) < 0.1 ? (sin < 0 ? 0 : 10) : 4;
  return {
    x: round2(CENTER_X + distance * cos),
    y: round2(CENTER_Y + distance * sin + baseline),
    textAnchor,
  };
}

/**
 * Muscle balance card (#55 del 2): a six-axis SVG radar with the selected period filled in the
 * accent color and the previous period dashed, plus two compact ratio lines. Takes ready numbers
 * as props and never computes balance metrics itself.
 */
export function MuscleBalanceCard({ current, previous, ratios }: Props) {
  const { t } = useTranslation('stats');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const currentValues = useMemo(() => BALANCE_REGIONS.map((region) => safeValue(current[region])), [current]);
  const previousValues = useMemo(() => BALANCE_REGIONS.map((region) => safeValue(previous[region])), [previous]);
  const maxValue = Math.max(0, ...currentValues, ...previousValues);
  const hasData = maxValue > 0;
  const hasCurrent = currentValues.some((value) => value > 0);
  const hasPrevious = previousValues.some((value) => value > 0);

  const renderRatioLine = (
    testID: string,
    leftLabel: string,
    rightLabel: string,
    leftValue: number,
    rightValue: number,
  ) => {
    const leftPct = clampPercent(leftValue);
    const rightPct = clampPercent(rightValue);
    return (
      <View key={testID} style={styles.ratioLine} testID={testID}>
        <View style={styles.ratioSide}>
          <Text style={styles.ratioLabel}>{leftLabel}</Text>
          <Text style={styles.ratioPct}>{t('balance.percent', { value: leftPct })}</Text>
        </View>
        <View style={styles.ratioBar}>
          <View style={[styles.ratioFill, { width: `${leftPct}%` }]} />
        </View>
        <View style={[styles.ratioSide, styles.ratioSideRight]}>
          <Text style={styles.ratioPct}>{t('balance.percent', { value: rightPct })}</Text>
          <Text style={styles.ratioLabel}>{rightLabel}</Text>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.card} testID="muscle-balance-card">
      <Text style={styles.title}>{t('balance.title')}</Text>
      {!hasData ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText} testID="muscle-balance-empty">
            {t('balance.empty')}
          </Text>
        </View>
      ) : (
        <>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={t('balance.a11y')}
            style={styles.radar}
            testID="muscle-balance-radar"
          >
            <Svg width="100%" height="100%" viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}>
              {GRID_LEVELS.map((level) => (
                <Polygon
                  key={level}
                  points={gridPoints(level)}
                  fill="none"
                  stroke={colors.border}
                  strokeWidth={1}
                />
              ))}
              {BALANCE_REGIONS.map((region, index) => {
                const end = pointAt(index, RADAR_RADIUS);
                return (
                  <Line
                    key={region}
                    x1={CENTER_X}
                    y1={CENTER_Y}
                    x2={end.x}
                    y2={end.y}
                    stroke={colors.border}
                    strokeWidth={1}
                  />
                );
              })}
              {hasPrevious ? (
                <Polygon
                  testID="muscle-balance-previous"
                  points={polygonPoints(previousValues, maxValue)}
                  fill="none"
                  stroke={colors.textMuted}
                  strokeWidth={1.5}
                  strokeDasharray="5,4"
                />
              ) : null}
              {hasCurrent ? (
                <Polygon
                  testID="muscle-balance-current"
                  points={polygonPoints(currentValues, maxValue)}
                  fill={colors.primary}
                  fillOpacity={0.24}
                  stroke={colors.primary}
                  strokeWidth={2}
                />
              ) : null}
              {BALANCE_REGIONS.map((region, index) => {
                const label = labelLayout(index);
                return (
                  <SvgText
                    fontFamily={fonts.medium}
                    key={region}
                    testID={`muscle-balance-label-${region}`}
                    x={label.x}
                    y={label.y}
                    fontSize={11}
                    fill={colors.textMuted}
                    textAnchor={label.textAnchor}
                  >
                    {t(`balance.regions.${region}`)}
                  </SvgText>
                );
              })}
            </Svg>
          </View>
          <View style={styles.legend}>
            <View style={styles.legendItem}>
              <Svg width={18} height={8}>
                <Line x1={0} y1={4} x2={18} y2={4} stroke={colors.primary} strokeWidth={2.5} />
              </Svg>
              <Text style={styles.legendText}>{t('balance.legend.current')}</Text>
            </View>
            {hasPrevious ? (
              <View style={styles.legendItem}>
                <Svg width={18} height={8}>
                  <Line
                    x1={0}
                    y1={4}
                    x2={18}
                    y2={4}
                    stroke={colors.textMuted}
                    strokeWidth={1.5}
                    strokeDasharray="4,3"
                  />
                </Svg>
                <Text style={styles.legendText}>{t('balance.legend.previous')}</Text>
              </View>
            ) : null}
          </View>
          {renderRatioLine(
            'muscle-balance-upper-lower',
            t('balance.upper'),
            t('balance.lower'),
            ratios.upperPct,
            ratios.lowerPct,
          )}
          {renderRatioLine(
            'muscle-balance-push-pull',
            t('balance.push'),
            t('balance.pull'),
            ratios.pushPct,
            ratios.pullPct,
          )}
        </>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      padding: 14,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      gap: 10,
    },
    title: {
      fontSize: 14,
      fontWeight: '700',
      color: colors.text,
    },
    radar: {
      alignSelf: 'center',
      width: '100%',
      maxWidth: VIEW_WIDTH,
      aspectRatio: VIEW_WIDTH / VIEW_HEIGHT,
    },
    legend: {
      flexDirection: 'row',
      justifyContent: 'center',
      gap: 16,
    },
    legendItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    legendText: {
      fontSize: 11,
      color: colors.textMuted,
    },
    emptyBox: {
      minHeight: 140,
      alignItems: 'center',
      justifyContent: 'center',
    },
    emptyText: {
      fontSize: 14,
      color: colors.textMuted,
      textAlign: 'center',
    },
    ratioLine: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    ratioSide: {
      flexDirection: 'row',
      alignItems: 'baseline',
      gap: 4,
      flexShrink: 0,
    },
    ratioSideRight: {
      justifyContent: 'flex-end',
    },
    ratioLabel: {
      fontSize: 12,
      fontWeight: '500',
      color: colors.textMuted,
    },
    ratioPct: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.text,
      fontVariant: ['tabular-nums'],
    },
    ratioBar: {
      flex: 1,
      minWidth: 24,
      height: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.neutral,
      overflow: 'hidden',
    },
    ratioFill: {
      height: 4,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
    },
  });
