/** Floating bubble to resume (or discard) the active workout from other screens. */
import { SymbolView } from 'expo-symbols';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';

import { type ThemeColors, useTheme } from '@/lib/theme';
import { PressableScale, useDragRelease } from '@/lib/ui';

import { confirmDiscardWorkout } from './confirmDiscard';
import { ElapsedClock } from './ElapsedClock';
import { formatElapsed } from './format';
import type { RestTimer } from './restTimer';

const NOOP_SUBSCRIBE = () => () => undefined;
const NOOP_GET = () => null;

interface Props {
  startedAt: Date;
  /** Optional rest timer: when running, the bubble displays remaining rest time (#89). */
  restTimer?: RestTimer;
  onPress: () => void;
  /** Called only after the user confirmed «Forkast». */
  onDiscard: () => void;
}

/**
 * Small bubble above the tabs while a workout is active: remaining rest time
 * (or «Fortsett økt» + elapsed workout time), an arrow to reopen, and a trash can to discard.
 */
export function ResumeBubble({ startedAt, restTimer, onPress, onDiscard }: Props) {
  const { t } = useTranslation('workout');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const restState = useSyncExternalStore(restTimer ? restTimer.subscribe : NOOP_SUBSCRIBE, restTimer ? restTimer.get : NOOP_GET);
  const [seenState, setSeenState] = useState(restState);
  const [restLeft, setRestLeft] = useState(() => (restTimer && restState ? restTimer.remainingS() : 0));
  if (seenState !== restState) {
    setSeenState(restState);
    setRestLeft(restTimer && restState ? restTimer.remainingS() : 0);
  }
  useEffect(() => {
    if (!restState || !restTimer) return;
    const id = setInterval(() => {
      const left = restTimer.remainingS();
      setRestLeft(left);
      if (left === 0) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [restState, restTimer]);

  // Drag it up to open the workout, as the sheet it opens comes from below.
  const drag = useDragRelease({ direction: -1, threshold: 24, follow: false, onRelease: onPress });

  return (
    <GestureDetector gesture={drag.gesture}>
    <Animated.View testID="resume-bubble" style={[styles.bubble, drag.style]}>
      <PressableScale
        style={({ pressed }) => [styles.resume, pressed && styles.pressed]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t('resume')}
      >
        <View style={styles.labels}>
          <Text style={styles.label}>
            {restLeft > 0
              ? t('rest.label', { time: formatElapsed(new Date(0), new Date(restLeft * 1000)) })
              : t('resume')}
          </Text>
          <ElapsedClock from={startedAt} style={styles.clock} />
        </View>
        <SymbolView name={{ ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }} tintColor={colors.onPrimary} size={24} />
      </PressableScale>
      <Pressable
        style={({ pressed }) => [styles.trash, pressed && styles.pressed]}
        onPress={() => confirmDiscardWorkout(t, onDiscard)}
        accessibilityRole="button"
        accessibilityLabel={t('discard.button')}
        hitSlop={8}
      >
        <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.onPrimary} size={22} />
      </Pressable>
    </Animated.View>
    </GestureDetector>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  bubble: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 12,
    marginBottom: 8,
    borderRadius: 14,
    backgroundColor: colors.primary,
    elevation: 4,
    overflow: 'hidden',
  },
  resume: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingLeft: 16,
    paddingRight: 12,
  },
  labels: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { color: colors.onPrimary, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  pressed: { backgroundColor: colors.primaryPressed },
  trash: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderLeftColor: colors.onPrimaryDivider,
  },
  clock: { color: colors.onPrimaryMuted, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
});
