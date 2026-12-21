/** Short live notice in the active workout when a ticked set is a new personal record (#30). */
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { kgToDisplayWeight } from '@/lib/weight';

/** How long the notice stays. */
export const PR_NOTICE_MS = 3500;

/** The set that just became a personal record. */
export interface PrNoticeData {
  setId: string;
  exerciseName: string;
  weightKg: number | null;
  reps: number | null;
}

interface Props {
  notice: PrNoticeData;
  onDismiss: () => void;
  /** How long it stays; PR_NOTICE_MS unless a test shortens it. */
  ms?: number;
}

/** «Ny personlig rekord»: does not block the screen, read out by screen readers, goes away by itself. */
export function PrNotice({ notice, onDismiss, ms = PR_NOTICE_MS }: Props) {
  const { t, i18n } = useTranslation('workout');
  const { weightUnit } = usePreferences().preferences;
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  useEffect(() => {
    const timer = setTimeout(onDismiss, ms);
    return () => clearTimeout(timer);
  }, [notice.setId, onDismiss, ms]);

  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const extraKg = notice.weightKg !== null && notice.weightKg > 0 ? notice.weightKg : null;
  const weight =
    extraKg !== null ? `${number.format(kgToDisplayWeight(extraKg, weightUnit))} ${weightUnit}` : t('pr.noWeight');
  // A bodyweight set without extra weight is a record on reps alone (#120).
  let detail = weight;
  if (notice.reps !== null) {
    detail = extraKg !== null ? t('pr.set', { weight, reps: notice.reps }) : t('pr.repsOnly', { reps: notice.reps });
  }
  const message = t('pr.notice', { name: notice.exerciseName, set: detail });
  // Android does not always read a live region that was just mounted, so announce it explicitly.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(message);
  }, [notice.setId]); // eslint-disable-line react-hooks/exhaustive-deps -- once per new PR set

  return (
    <View
      testID="pr-notice"
      style={styles.bar}
      accessibilityRole="alert"
      pointerEvents="none"
    >
      <View style={styles.tag}>
        <Text style={styles.tagText}>{t('set.pr')}</Text>
      </View>
      <Text style={styles.text} numberOfLines={2}>
        {message}
      </Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginHorizontal: 12,
      marginBottom: 8,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderRadius: radius.md,
      backgroundColor: colors.primarySoft,
      borderWidth: 1,
      borderColor: colors.border,
    },
    tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: colors.primary },
    tagText: { color: colors.onPrimary, fontSize: 12, fontWeight: '800' },
    text: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '600' },
  });
