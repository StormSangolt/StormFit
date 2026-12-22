/** Stats for one exercise: heaviest set, best estimated 1RM, number of workouts and a progress chart by period. */
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { usePreferences } from "@/lib/preferences";
import { radius, spacing, type ThemeColors, useTheme } from "@/lib/theme";
import { kgToDisplayWeight } from "@/lib/weight";

import type { ExerciseProgressPoint, ExerciseRecord } from "./exerciseRecords";
import {
  type ChartPeriod,
  computeYAxisTicks,
  filterByChartPeriod,
  ProgressChart,
} from "./ProgressChart";
import { createStatsHeaderStyles } from "./StatsScreen";

type Metric = "e1rm" | "heaviest";

const PERIODS: readonly ChartPeriod[] = ["3m", "1y", "all"];

interface Props {
  /** Null when the exercise has no sets with a load (or does not exist). */
  record: ExerciseRecord | null;
  progress: ExerciseProgressPoint[];
  onBack: () => void;
  /** Optional clock override for deterministic tests. */
  now?: Date;
}

/** One exercise: its records and an interactive graph of estimated 1RM or heaviest weight over selectable periods. */
export function ExerciseStatsScreen({
  record,
  progress,
  onBack,
  now: nowProp,
}: Props) {
  const { t, i18n } = useTranslation("stats");
  const { colors } = useTheme();
  const { preferences } = usePreferences();
  const unit = preferences.weightUnit;
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [metric, setMetric] = useState<Metric>("e1rm");
  const [period, setPeriod] = useState<ChartPeriod>("all");
  const now = useMemo(() => nowProp ?? new Date(), [nowProp]);
  const number = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  const date = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "short",
    year: "2-digit",
  });

  const inPeriod = useMemo(
    () => filterByChartPeriod(progress, period, now),
    [progress, period, now],
  );
  // Workouts with only >12-rep sets have no e1RM (#125), and those with only body weight no heaviest weight (#59).
  const filtered = useMemo(
    () =>
      inPeriod.flatMap((p) => {
        const kg = metric === "e1rm" ? p.bestE1rmKg : p.heaviestKg;
        return kg === null ? [] : [{ startedAt: p.startedAt, kg }];
      }),
    [inPeriod, metric],
  );
  // Stored in kg; converted once here so the axis ticks are round numbers in the user's unit (#127).
  const values = filtered.map((p) => kgToDisplayWeight(p.kg, unit));
  const [topTick, midTick, bottomTick] = computeYAxisTicks(values);
  /** Formats a value already in the display unit. */
  const weight = (v: number) => t("weight", { value: number.format(v), unit });
  const midIdx = filtered.length >= 3 ? Math.floor(filtered.length / 2) : -1;

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button">
          <Text style={styles.link}>{t("back")}</Text>
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {record?.name ?? t("title")}
        </Text>
        <View style={styles.headerSide} />
      </View>
      {record ? (
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.tiles}>
            <Tile
              label={t("records.heaviest")}
              value={
                record.heaviestKg === null || record.heaviestReps === null
                  ? t("exerciseRecords.none")
                  : t("heaviestSet", {
                      weight: number.format(
                        kgToDisplayWeight(record.heaviestKg, unit),
                      ),
                      unit,
                      reps: record.heaviestReps,
                    })
              }
              styles={styles}
            />
            <Tile
              label={t("records.e1rm")}
              value={
                record.bestE1rmKg === null
                  ? t("exerciseRecords.none")
                  : weight(kgToDisplayWeight(record.bestE1rmKg, unit))
              }
              styles={styles}
            />
            <Tile
              label={t("records.workouts")}
              value={String(record.workouts)}
              styles={styles}
            />
          </View>
          {record.bestE1rmKg !== null && record.e1rmBodyWeightKg !== null ? (
            <Text style={styles.bodyWeightNote} testID="stats-body-weight">
              {t("bodyWeightNote", {
                total: weight(kgToDisplayWeight(record.bestE1rmKg, unit)),
                body: weight(kgToDisplayWeight(record.e1rmBodyWeightKg, unit)),
                extra: weight(kgToDisplayWeight(record.bestE1rmKg - record.e1rmBodyWeightKg, unit)),
              })}
            </Text>
          ) : null}
          <View style={styles.card}>
            <View style={styles.segment} accessibilityRole="tablist">
              {(["e1rm", "heaviest"] as const).map((m) => (
                <Pressable
                  key={m}
                  style={[
                    styles.segmentItem,
                    metric === m && styles.segmentItemOn,
                  ]}
                  onPress={() => setMetric(m)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: metric === m }}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      metric === m && styles.segmentTextOn,
                    ]}
                  >
                    {t(`metric.${m}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.periodRow} accessibilityRole="tablist">
              {PERIODS.map((p) => (
                <Pressable
                  key={p}
                  testID={`stats-period-${p}`}
                  style={[
                    styles.periodChip,
                    period === p && styles.periodChipOn,
                  ]}
                  onPress={() => setPeriod(p)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: period === p }}
                >
                  <Text
                    style={[
                      styles.periodText,
                      period === p && styles.periodTextOn,
                    ]}
                  >
                    {t(`period.${p}`)}
                  </Text>
                </Pressable>
              ))}
            </View>
            {filtered.length >= 2 ? (
              <ProgressChart
                points={filtered.map((p, i) => ({
                  x: p.startedAt.getTime(),
                  y: values[i]!,
                  valueLabel: weight(values[i]!),
                  dateLabel: date.format(p.startedAt),
                }))}
                topLabel={number.format(topTick)}
                midLabel={number.format(midTick)}
                bottomLabel={number.format(bottomTick)}
                yDomain={[bottomTick, topTick]}
                startLabel={date.format(filtered[0]!.startedAt)}
                midDateLabel={
                  midIdx >= 0
                    ? date.format(filtered[midIdx]!.startedAt)
                    : undefined
                }
                endLabel={date.format(filtered[filtered.length - 1]!.startedAt)}
                tapHint={t("chart.tapHint")}
                accessibilityLabel={t("chart.a11y", {
                  metric: t(`metric.${metric}`),
                  from: date.format(filtered[0]!.startedAt),
                  to: date.format(filtered[filtered.length - 1]!.startedAt),
                  first: number.format(values[0]!),
                  last: number.format(values[values.length - 1]!),
                  unitSpoken: t(`row.unitSpoken.${unit}`),
                })}
              />
            ) : (
              <Text style={styles.note}>
                {inPeriod.length >= 2
                  ? t(metric === "e1rm" ? "chart.fewE1rm" : "chart.fewHeaviest")
                  : progress.length >= 2
                    ? t("chart.emptyPeriod")
                    : t("chart.onePoint")}
              </Text>
            )}
          </View>
        </ScrollView>
      ) : (
        <Text style={styles.note}>{t("notFound")}</Text>
      )}
    </SafeAreaView>
  );
}

function Tile({
  label,
  value,
  styles,
}: {
  label: string;
  value: string;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View
      style={styles.tile}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.tileLabel} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    ...createStatsHeaderStyles(colors),
    screen: { flex: 1, backgroundColor: colors.background },
    container: {
      paddingHorizontal: spacing.screen,
      paddingBottom: spacing.screen,
      gap: 12,
    },
    tiles: { flexDirection: "row", gap: spacing.compact },
    tile: {
      flex: 1,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      alignItems: "center",
      gap: 2,
    },
    tileValue: { fontSize: 18, fontWeight: "700", color: colors.primary },
    tileLabel: { fontSize: 12, color: colors.textMuted, textAlign: "center" },
    card: {
      padding: spacing.card,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 14,
    },
    segment: {
      flexDirection: "row",
      padding: 3,
      borderRadius: radius.md,
      backgroundColor: colors.neutral,
    },
    segmentItem: {
      flex: 1,
      paddingVertical: 7,
      borderRadius: radius.sm,
      alignItems: "center",
    },
    segmentItemOn: { backgroundColor: colors.surface },
    segmentText: { fontSize: 13, fontWeight: "600", color: colors.neutralText },
    segmentTextOn: { color: colors.primary },
    periodRow: { flexDirection: "row", gap: 6 },
    periodChip: {
      paddingVertical: 5,
      paddingHorizontal: 11,
      borderRadius: radius.pill,
      backgroundColor: colors.neutral,
    },
    periodChipOn: { backgroundColor: colors.primarySoft },
    periodText: { fontSize: 12, fontWeight: "600", color: colors.textMuted },
    periodTextOn: { color: colors.primary },
    bodyWeightNote: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
    note: {
      color: colors.textMuted,
      textAlign: "center",
      lineHeight: 20,
      padding: spacing.card,
    },
  });
