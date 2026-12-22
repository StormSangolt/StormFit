import { type ReactNode, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ErrorView } from '@/lib/ErrorView';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { SegmentedControl } from '@/lib/ui';

import { EquipmentIcon, normalizeEquipment } from './EquipmentIcon';
import { EXERCISES_ERRORS } from './errors';
import { ExerciseArtwork } from './ExerciseArtwork';
import { MuscleMap } from './MuscleMap';
import { type ExerciseListItem, muscleGroups, type MuscleGroup } from './search';

interface Props {
  exercise: ExerciseListItem | null;
  onBack: () => void;
  /** Retries loading the exercise when the error page is showing. */
  onRetry?: () => void;
  /** The exercise's past sessions, composed by the route (stats depends on exercises, not the reverse). */
  history?: ReactNode;
  /** The exercise's records card, composed by the route like `history`. */
  records?: ReactNode;
  /** The exercise's progress graph, composed by the route like `history`. */
  chart?: ReactNode;
  /** How to do the exercise, one step per line. No source has these yet, so the tab shows its empty state. */
  instructions?: string | null;
}

type Tab = 'overview' | 'history' | 'howTo';

/**
 * One exercise in tabs: overview (artwork, equipment, muscles, optional graph and records), history (only when given)
 * and how to do it. Offline data only.
 */
export function ExerciseDetailScreen({
  exercise,
  onBack,
  onRetry,
  history,
  records,
  chart,
  instructions,
}: Props) {
  const { t } = useTranslation('exercises');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [tab, setTab] = useState<Tab>('overview');
  const tabs: Tab[] = history === undefined ? ['overview', 'howTo'] : ['overview', 'history', 'howTo'];
  const steps = (instructions ?? '')
    .split('\n')
    .map((step) => step.trim())
    .filter((step) => step.length > 0);

  const equipmentKey = exercise ? normalizeEquipment(exercise.equipment) : 'none';
  const muscleLabel = (muscle: string) =>
    (muscleGroups as readonly string[]).includes(muscle) ? t(`muscle.${muscle as MuscleGroup}`) : muscle;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button">
          <Text style={styles.link}>{t('detail.back')}</Text>
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {t('detail.title')}
        </Text>
        <View style={styles.headerSide} />
      </View>

      {!exercise ? (
        <ErrorView code={EXERCISES_ERRORS.notFound.code} onRetry={onRetry ?? onBack} />
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={styles.name} accessibilityRole="header">
            {exercise.name}
          </Text>
          <SegmentedControl
            options={tabs.map((value) => ({ value, label: t(`detail.tabs.${value}`) }))}
            value={tab}
            onChange={setTab}
            testID="exercise-detail-tabs"
          />

          {tab === 'overview' ? (
            <>
              <View style={styles.hero}>
                <ExerciseArtwork
                  hevyTemplateId={exercise.hevyTemplateId}
                  primaryMuscles={exercise.primaryMuscles}
                  secondaryMuscles={exercise.secondaryMuscles}
                  equipment={exercise.equipment}
                  size={160}
                />
                <View style={styles.equipmentRow}>
                  <EquipmentIcon equipment={exercise.equipment} size={18} color={colors.textMuted} />
                  <Text style={styles.equipmentText}>
                    {t('detail.equipment')}: {t(`equipment.${equipmentKey}`)}
                  </Text>
                </View>
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>{t('detail.muscles')}</Text>
                <MuscleMap
                  primaryMuscles={exercise.primaryMuscles}
                  secondaryMuscles={exercise.secondaryMuscles}
                  side="both"
                  height={170}
                />
                <MuscleList
                  label={t('detail.primaryMuscles')}
                  muscles={exercise.primaryMuscles}
                  muscleLabel={muscleLabel}
                  noneLabel={t('detail.none')}
                  styles={styles}
                />
                <MuscleList
                  label={t('detail.secondaryMuscles')}
                  muscles={exercise.secondaryMuscles}
                  muscleLabel={muscleLabel}
                  noneLabel={t('detail.none')}
                  styles={styles}
                />
              </View>

              {chart}

              {records !== undefined ? (
                <View style={styles.section} testID="exercise-detail-records">
                  <Text style={styles.sectionTitle} accessibilityRole="header">
                    {t('detail.records')}
                  </Text>
                  {records}
                </View>
              ) : null}
            </>
          ) : null}

          {tab === 'history' && history !== undefined ? (
            <View testID="exercise-detail-history">{history}</View>
          ) : null}

          {tab === 'howTo' ? (
            <View style={styles.card} testID="exercise-detail-how-to">
              {steps.length > 0 ? (
                steps.map((step, i) => (
                  <Text key={i} style={styles.step}>
                    {i + 1}. {step}
                  </Text>
                ))
              ) : (
                <Text style={styles.none}>{t('detail.noInstructions')}</Text>
              )}
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function MuscleList({
  label,
  muscles,
  muscleLabel,
  noneLabel,
  styles,
}: {
  label: string;
  muscles: readonly string[];
  muscleLabel: (muscle: string) => string;
  noneLabel: string;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>{label}</Text>
      {muscles.length > 0 ? (
        <View style={styles.chips}>
          {muscles.map((muscle) => (
            <View key={muscle} style={styles.chip}>
              <Text style={styles.chipText}>{muscleLabel(muscle)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.none}>{noneLabel}</Text>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.screen,
      paddingVertical: 12,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerSide: { width: 48 },
    headerTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
    link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
    content: {
      paddingHorizontal: spacing.screen,
      paddingVertical: spacing.section,
      gap: 14,
    },
    hero: {
      alignItems: 'center',
      gap: 12,
      padding: spacing.card,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    name: { fontSize: 22, fontWeight: '700', color: colors.text, textAlign: 'center' },
    equipmentRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    equipmentText: { fontSize: 14, color: colors.textMuted },
    card: {
      padding: spacing.card,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 14,
    },
    sectionTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
    section: { gap: 6 },
    sectionLabel: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    chipText: { fontSize: 13, fontWeight: '600', color: colors.primary },
    none: { fontSize: 14, color: colors.textMuted },
    step: { fontSize: 14, lineHeight: 20, color: colors.text },
  });
