/** Stats for one exercise: heaviest set, best estimated 1RM, number of workouts and a progress chart by period. */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";

import { usePreferences } from "@/lib/preferences";
import { radius, spacing, type ThemeColors, useTheme } from "@/lib/theme";
import { MetricRow, ScreenHeader, ScreenSafeArea, Text } from "@/lib/ui";
import { kgToDisplayWeight } from "@/lib/weight";

import { ExerciseProgressCard } from "./ExerciseProgressCard";
import type { ExerciseProgressPoint, ExerciseRecord } from "./exerciseRecords";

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
  const number = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  /** Formats a value already in the display unit. */
  const weight = (v: number) => t("weight", { value: number.format(v), unit });

  return (
    <ScreenSafeArea style={styles.screen} edges={["top", "bottom"]}>
      <ScreenHeader title={record?.name ?? t("title")} onBack={onBack} />
      {record ? (
        <ScrollView contentContainerStyle={styles.container}>
          <View style={styles.card}>
            <MetricRow
              items={[
                {
                  label: t("records.heaviest"),
                  value:
                    record.heaviestKg === null || record.heaviestReps === null
                      ? t("exerciseRecords.none")
                      : t("heaviestSet", {
                          weight: number.format(kgToDisplayWeight(record.heaviestKg, unit)),
                          unit,
                          reps: record.heaviestReps,
                        }),
                },
                {
                  label: t("records.e1rm"),
                  value:
                    record.bestE1rmKg === null
                      ? t("exerciseRecords.none")
                      : weight(kgToDisplayWeight(record.bestE1rmKg, unit)),
                },
                { label: t("records.workouts"), value: String(record.workouts) },
              ].map((item) => ({ ...item, accessibilityLabel: `${item.label}: ${item.value}` }))}
              columns={2}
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
          <ExerciseProgressCard progress={progress} now={nowProp} />
        </ScrollView>
      ) : (
        <Text style={styles.note}>{t("notFound")}</Text>
      )}
    </ScreenSafeArea>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    container: {
      paddingHorizontal: spacing.screen,
      paddingBottom: spacing.screen,
      gap: 12,
    },
    card: {
      padding: spacing.card,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
    },
    bodyWeightNote: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
    note: {
      color: colors.textMuted,
      textAlign: "center",
      lineHeight: 20,
      padding: spacing.card,
    },
  });
