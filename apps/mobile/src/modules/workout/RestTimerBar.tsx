/** Bar with the running rest countdown and buttons to adjust or skip it. */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type ThemeColors, useTheme } from '@/lib/theme';
import { PRESSED } from '@/lib/ui';

import { formatElapsed } from './format';
import type { RestTimer } from './restTimer';

const STEP_S = 15;

/** The running rest: time left, −15 s / +15 s and «Hopp over». Hidden when no rest is running. */
export function RestTimerBar({ timer }: { timer: RestTimer }) {
  const { t } = useTranslation('workout');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const state = useSyncExternalStore(timer.subscribe, timer.get);
  const [seenState, setSeenState] = useState(state);
  const [left, setLeft] = useState(() => (state ? timer.remainingS() : 0));
  if (seenState !== state) {
    setSeenState(state);
    setLeft(state ? timer.remainingS() : 0);
  }
  useEffect(() => {
    if (!state) return;
    // Redraw while the rest runs; stop at 0 so a finished rest costs nothing. A new rest starts it again.
    const id = setInterval(() => {
      const remaining = timer.remainingS();
      setLeft(remaining);
      if (remaining === 0) clearInterval(id);
    }, 250);
    return () => clearInterval(id);
  }, [state, timer]);

  if (!state || left === 0) return null;

  const buttonStyle = ({ pressed }: { pressed: boolean }) => [styles.button, pressed && styles.pressed];

  return (
    <View style={styles.bar}>
      <View style={[styles.progress, { width: `${(left / state.totalS) * 100}%` }]} />
      <Pressable style={buttonStyle} onPress={() => timer.adjust(-STEP_S)} hitSlop={8}>
        <Text style={styles.buttonText}>−{STEP_S}</Text>
      </Pressable>
      <Text style={styles.time}>{t('rest.label', { time: formatElapsed(new Date(0), new Date(left * 1000)) })}</Text>
      <Pressable style={buttonStyle} onPress={() => timer.adjust(STEP_S)} hitSlop={8}>
        <Text style={styles.buttonText}>+{STEP_S}</Text>
      </Pressable>
      <Pressable style={buttonStyle} onPress={timer.skip} hitSlop={8}>
        <Text style={styles.buttonText}>{t('rest.skip')}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 8,
    padding: 10,
    borderRadius: 14,
    backgroundColor: colors.primary,
    overflow: 'hidden',
  },
  progress: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.onPrimaryFill },
  time: { flex: 1, color: colors.onPrimary, fontSize: 18, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'] },
  button: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.onPrimaryFill },
  pressed: PRESSED,
  buttonText: { color: colors.onPrimary, fontWeight: '700' },
});
