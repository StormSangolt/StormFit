/** Top of the active workout: minimize, elapsed time, «Fullfør», with the live volume and set count under the clock. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { PressableScale, PRESSED } from '@/lib/ui';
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
    <View style={styles.header}>
      <View style={styles.side}>
        <Pressable onPress={onMinimize} hitSlop={12} style={({ pressed }) => pressed && styles.pressedSoft}>
          <Text style={styles.link}>{t('minimize')}</Text>
        </Pressable>
      </View>
      <View style={styles.center}>
        <ElapsedClock from={workout.startedAt} style={styles.clock} />
        <Text testID="active-live-stats" style={styles.liveStats} numberOfLines={1}>
          {t('active.liveStats', {
            volume: formatVolume(liveStats.volumeKg, weightUnit, i18n.language),
            count: liveStats.workingSets,
          })}
        </Text>
      </View>
      <View style={[styles.side, styles.sideEnd]}>
        <PressableScale
          style={({ pressed }) => [styles.finish, pressed && { backgroundColor: themeColors.primaryPressed }]}
          onPress={onFinish}
        >
          <Text style={styles.finishText}>{t('finish.button')}</Text>
        </PressableScale>
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: spacing.screen,
      paddingVertical: 10,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    // Equal sides keep the clock in the middle whatever the buttons say.
    side: { flex: 1, alignItems: 'flex-start' },
    sideEnd: { alignItems: 'flex-end' },
    center: { alignItems: 'center' },
    liveStats: { fontSize: 12, color: colors.textMuted, fontVariant: ['tabular-nums'] },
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
    pressedSoft: PRESSED,
  });
