/** Stats for one exercise: heaviest set, best estimated 1RM, number of workouts and a progress chart by period. */
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { usePreferences } from "@/lib/preferences";
import { radius, spacing, type ThemeColors, useTheme } from "@/lib/theme";
import { kgToDisplayWeight } from "@/lib/weight";

import { ExerciseProgressCard } from "./ExerciseProgressCard";
import type { ExerciseProgressPoint, ExerciseRecord } from "./exerciseRecords";
import { createStatsHeaderStyles } from "./StatsScreen";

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
          <ExerciseProgressCard progress={progress} now={nowProp} />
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
    bodyWeightNote: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
    note: {
      color: colors.textMuted,
      textAlign: "center",
      lineHeight: 20,
      padding: spacing.card,
    },
  });
