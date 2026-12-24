import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { ExerciseArtwork } from '@/modules/exercises';
import { PressableScale } from '@/lib/ui';

import type { RoutineView } from './routineStorage';
import { TemplateBadge } from './TemplateBadge';

interface Props {
  routine: RoutineView;
  onStart: () => void;
  onEdit: () => void;
  onClose: () => void;
  /** Opens the exercise page when an exercise is tapped (#33). */
  onOpenExercise?: (exerciseId: string) => void;
}

/** What a routine holds before starting it: the exercises in order with their sets, and «Start rutine». */
export function RoutinePreviewScreen({ routine, onStart, onEdit, onClose, onOpenExercise }: Props) {
  const { t } = useTranslation('routines');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={12}>
          <Text style={styles.link}>{t('preview.close')}</Text>
        </Pressable>
        <Pressable onPress={onEdit} hitSlop={12}>
          <Text style={styles.link}>{t('preview.edit')}</Text>
        </Pressable>
      </View>
      <View style={styles.titleRow}>
        <Text style={styles.title}>{routine.name}</Text>
        {routine.templateDayId ? <TemplateBadge /> : null}
      </View>
      <FlatList
        style={styles.flex}
        contentContainerStyle={styles.list}
        data={routine.exercises}
        keyExtractor={(e) => e.id}
        renderItem={({ item }) => (
          <Pressable
            testID={`routine-exercise-${item.id}`}
            disabled={!onOpenExercise}
            onPress={() => onOpenExercise?.(item.exerciseId)}
            accessibilityRole={onOpenExercise ? 'link' : undefined}
            accessibilityLabel={onOpenExercise ? t('preview.openExercise', { name: item.name }) : undefined}
            style={({ pressed }) => [styles.row, pressed && styles.pressedSoft]}
          >
            <ExerciseArtwork {...item.artwork} size={36} />
            <Text style={[styles.name, styles.flex]} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.sets}>{t('editor.sets', { count: item.targetSets })}</Text>
          </Pressable>
        )}
      />
      <PressableScale
        style={({ pressed }) => [styles.start, pressed && styles.startPressed]}
        onPress={onStart}
        accessibilityRole="button"
      >
        <Text style={styles.startText}>{t('start')}</Text>
      </PressableScale>
    </SafeAreaView>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.screen,
      paddingVertical: 14,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
    titleRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: 10,
      rowGap: 4,
      paddingHorizontal: spacing.screen,
      paddingTop: 16,
    },
    title: { maxWidth: '100%', fontSize: 26, fontWeight: '700', letterSpacing: -0.4, color: colors.text },
    list: { padding: spacing.screen, gap: spacing.compact },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      padding: spacing.card,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 8,
    },
    name: { fontSize: 15, fontWeight: '700', color: colors.text },
    sets: { color: colors.textMuted, fontWeight: '600', fontVariant: ['tabular-nums'] },
    pressedSoft: { opacity: 0.72 },
    start: {
      margin: spacing.screen,
      minHeight: 52,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    startPressed: { backgroundColor: colors.primaryPressed },
    startText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  });
