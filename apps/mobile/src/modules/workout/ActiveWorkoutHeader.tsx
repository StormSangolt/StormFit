/** Top of the active workout: minimize, elapsed time, «Fullfør» and the live volume and set count. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { radius, spacing, type ThemeColors, TOUCH_TARGET, useTheme } from '@/lib/theme';
import { PressableScale, PRESSED, Text } from '@/lib/ui';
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
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { weightUnit } = usePreferences().preferences;
  const liveStats = summarizeWorkout(workout, new Date());

  const total = liveStats.completedSets + liveStats.incompleteSets;

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <View style={styles.side}>
          <Pressable
            onPress={onMinimize}
            hitSlop={12}
            accessibilityRole="button"
            style={({ pressed }) => [styles.minimize, pressed && styles.pressedSoft]}
          >
            <Text style={styles.link}>{t('minimize')}</Text>
          </Pressable>
        </View>
        <ElapsedClock from={workout.startedAt} style={styles.clock} />
        <View style={[styles.side, styles.sideEnd]}>
          <PressableScale
            accessibilityRole="button"
            style={({ pressed }) => [styles.finish, pressed && styles.finishPressed]}
            onPress={onFinish}
          >
            <Text style={styles.finishText}>{t('finish.button')}</Text>
          </PressableScale>
        </View>
      </View>
      <View style={styles.liveStats} testID="active-live-stats">
        <View style={styles.liveStatItem}>
          <Text style={styles.liveStatLabel}>{t('active.volumeLabel')}</Text>
          <Text style={styles.liveStatValue}>{formatVolume(liveStats.volumeKg, weightUnit, i18n.language)}</Text>
        </View>
        <View style={styles.liveStatItem}>
          <Text style={styles.liveStatLabel}>{t('active.setsLabel')}</Text>
          <Text style={styles.liveStatValue}>{liveStats.workingSets}</Text>
        </View>
      </View>
      {/* How many of the sets are ticked, warmups included. The numbers above say the same to a screen reader. */}
      <View style={styles.track} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View
          testID="active-progress"
          style={[styles.fill, { width: `${total === 0 ? 0 : Math.round((liveStats.completedSets / total) * 100)}%` }]}
        />
      </View>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { paddingHorizontal: spacing.screen, paddingTop: 6, paddingBottom: 10, gap: 6 },
    header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    // Equal sides keep the clock in the middle.
    side: { flexGrow: 1, flexShrink: 0, flexBasis: 84, alignItems: 'flex-start' },
    sideEnd: { alignItems: 'flex-end' },
    minimize: { minHeight: TOUCH_TARGET, justifyContent: 'center' },
    link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
    clock: { fontSize: 28, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
    finish: {
      minHeight: TOUCH_TARGET,
      paddingVertical: 8,
      paddingHorizontal: 15,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      justifyContent: 'center',
    },
    finishPressed: { backgroundColor: colors.primaryPressed },
    finishText: { color: colors.onPrimary, fontWeight: '700' },
    liveStats: { flexDirection: 'row', justifyContent: 'center', gap: 20 },
    liveStatItem: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
    liveStatLabel: { fontSize: 14, fontWeight: '500', color: colors.textMuted },
    liveStatValue: { fontSize: 15, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
    track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden', marginTop: 2 },
    fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
    pressedSoft: PRESSED,
  });
