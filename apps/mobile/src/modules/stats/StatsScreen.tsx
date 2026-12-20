/** Stats overview screen: one row per exercise with heaviest set and best estimated 1RM; tapping opens that exercise. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { EmptyState } from '@/lib/ui';

import type { ExerciseRecord } from './exerciseRecords';

interface Props {
  records: ExerciseRecord[];
  onBack: () => void;
  onOpenExercise: (exerciseId: string) => void;
  onStartWorkout?: () => void;
}

/** Statistikk: every exercise lifted with weight, with heaviest lift and best estimated 1RM. Tap for the graph. */
export function StatsScreen({ records, onBack, onOpenExercise, onStartWorkout }: Props) {
  const { t, i18n } = useTranslation('stats');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const number = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button">
          <Text style={styles.link}>{t('back')}</Text>
        </Pressable>
        <Text style={styles.headerTitle}>{t('title')}</Text>
        <View style={styles.headerSide} />
      </View>
      <FlatList
        testID="stats-exercises"
        data={records}
        keyExtractor={(r) => r.exerciseId}
        contentContainerStyle={styles.container}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <EmptyState
              testID="stats-empty-state"
              icon={{ ios: 'chart.bar', android: 'bar_chart', web: 'bar_chart' }}
              title={t('emptyTitle')}
              description={t('empty')}
              actionLabel={onStartWorkout ? t('emptyAction') : undefined}
              onAction={onStartWorkout}
              actionTestID="stats-empty-action"
            />
          </View>
        }
        renderItem={({ item }) => {
          const set = t('heaviestSet', {
            kg: number.format(item.heaviestKg),
            reps: item.heaviestReps,
          });
          const e1rm = number.format(item.bestE1rmKg);
          return (
            <Pressable
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => onOpenExercise(item.exerciseId)}
              accessibilityRole="button"
              accessibilityLabel={t('row.a11y', {
                name: item.name,
                set,
                value: e1rm,
              })}
            >
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.sub}>
                  {t('row.heaviest', { set })} · {t('row.e1rm', { value: e1rm })}
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

export function createStatsHeaderStyles(colors: ThemeColors) {
  return {
    header: {
      flexDirection: 'row' as const,
      alignItems: 'center' as const,
      paddingHorizontal: spacing.screen,
      paddingVertical: 12,
      gap: 8,
    },
    link: {
      color: colors.primary,
      fontSize: 15,
      fontWeight: '600' as const,
      minWidth: 64,
    },
    headerTitle: {
      flex: 1,
      textAlign: 'center' as const,
      fontSize: 17,
      fontWeight: '700' as const,
      color: colors.text,
    },
    headerSide: { minWidth: 64 },
  };
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    ...createStatsHeaderStyles(colors),
    screen: { flex: 1, backgroundColor: colors.background },
    container: {
      paddingHorizontal: spacing.screen,
      paddingBottom: spacing.screen,
      gap: 8,
    },
    flex: { flex: 1 },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    rowPressed: { backgroundColor: colors.surfaceMuted },
    name: { fontSize: 15, fontWeight: '700', color: colors.text },
    sub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
    chevron: { color: colors.primary, fontSize: 20, fontWeight: '600' },
    emptyWrap: {
      marginTop: 12,
    },
  });
