/** Top of the active workout: minimize, elapsed time, «Fullfør» and the live volume and set count. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { PressableScale } from '@/lib/ui';
import { formatVolume } from '@/lib/weight';

import { ElapsedClock } from './ElapsedClock';
import type { WorkoutView } from './storage';
import { summarizeWorkout } from './summary';

interface Props {
  workout: WorkoutView;
  onMinimize: () => void;
  onFinish: () => void;
}

export function ActiveWorkoutHeader({ workout, onMinimize, onFinish }: Props) {
  const { t, i18n } = useTranslation('workout');
  const { colors: themeColors } = useTheme();
  const styles = useMemo(() => createStyles(themeColors), [themeColors]);
  const { weightUnit } = usePreferences().preferences;
  const liveStats = summarizeWorkout(workout, new Date());

  return (
    <>
    <View style={[styles.header, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}>
      <Pressable onPress={onMinimize} hitSlop={12} style={({ pressed }) => pressed && styles.pressedSoft}>
        <Text style={[styles.link, { color: themeColors.primary }]}>{t('minimize')}</Text>
      </Pressable>
      <ElapsedClock from={workout.startedAt} style={[styles.clock, { color: themeColors.text }]} />
      <PressableScale
        style={({ pressed }) => [
          styles.finish,
          { backgroundColor: pressed ? themeColors.primaryPressed : themeColors.primary },
        ]}
        onPress={onFinish}
      >
        <Text style={[styles.finishText, { color: themeColors.onPrimary }]}>{t('finish.button')}</Text>
      </PressableScale>
    </View>

    <View
      style={[styles.liveStats, { backgroundColor: themeColors.surface, borderBottomColor: themeColors.border }]}
      testID="active-live-stats"
    >
      <View style={styles.liveStatItem}>
        <Text style={[styles.liveStatLabel, { color: themeColors.textMuted }]}>{t('active.volumeLabel')}</Text>
        <Text style={[styles.liveStatValue, { color: themeColors.text }]}>
          {formatVolume(liveStats.volumeKg, weightUnit, i18n.language)}
        </Text>
      </View>
      <View style={[styles.liveStatDivider, { backgroundColor: themeColors.border }]} />
      <View style={styles.liveStatItem}>
        <Text style={[styles.liveStatLabel, { color: themeColors.textMuted }]}>{t('active.setsLabel')}</Text>
        <Text style={[styles.liveStatValue, { color: themeColors.text }]}>{liveStats.workingSets}</Text>
      </View>
    </View>
    </>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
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
    liveStats: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: spacing.screen,
      paddingVertical: 8,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    liveStatItem: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 6 },
    liveStatLabel: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase' },
    liveStatValue: { fontSize: 14, fontWeight: '700', color: colors.primary, fontVariant: ['tabular-nums'] },
    liveStatDivider: { width: 1, height: 16, backgroundColor: colors.border },
    link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
    clock: { fontSize: 17, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
    finish: {
      minHeight: 38,
      paddingVertical: 8,
      paddingHorizontal: 15,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      justifyContent: 'center',
    },
    finishText: { color: colors.onPrimary, fontWeight: '700' },
    pressedSoft: { opacity: 0.72, transform: [{ scale: 0.98 }] },
  });
