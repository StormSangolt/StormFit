/** Celebratory live notice in the active workout when a ticked set is a new personal record (#30, #144). */
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { usePreferences } from '@/lib/preferences';
import { radius, type ResolvedScheme, type ThemeColors, useTheme } from '@/lib/theme';
import { Text } from '@/lib/ui';
import { kgToDisplayWeight } from '@/lib/weight';

import {
  CONFETTI_PIECES,
  type ConfettiPieceSpec,
  PR_CONFETTI_DELAY_MS,
  PR_CONFETTI_DURATION_MS,
  PR_EXIT_MS,
  PR_GLINT_DELAY_MS,
  PR_GLINT_DURATION_MS,
  prCelebrationPalette,
  type PrCelebrationPalette,
} from './prCelebration';

/** How long the notice stays. */
export const PR_NOTICE_MS = 3500;

/** The set that just became a personal record. */
export interface PrNoticeData {
  setId: string;
  exerciseName: string;
  weightKg: number | null;
  reps: number | null;
  /** Which record the set is; without it the notice only says «new personal record». */
  kind?: 'top_weight' | 'most_reps_at_weight' | 'most_reps_without_weight' | 'best_e1rm';
  /** The new estimated 1RM, for `best_e1rm`. */
  e1rmKg?: number;
}

interface Props {
  notice: PrNoticeData;
  onDismiss: () => void;
  /** How long it stays; PR_NOTICE_MS unless a test shortens it. */
  ms?: number;
}

function TrophySvg({ fill, accent }: { fill: string; accent: string }) {
  return (
    <Svg width={28} height={28} viewBox="0 0 28 28" testID="pr-trophy-icon">
      {/* Cup bowl */}
      <Path
        d="M8 4h12v7a6 6 0 0 1-12 0V4Z"
        fill={fill}
      />
      {/* Left handle */}
      <Path
        d="M8 6H5.2a1.7 1.7 0 0 0-1.7 1.7v.8A4.5 4.5 0 0 0 8 13"
        fill="none"
        stroke={fill}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Right handle */}
      <Path
        d="M20 6h2.8a1.7 1.7 0 0 1 1.7 1.7v.8A4.5 4.5 0 0 1 20 13"
        fill="none"
        stroke={fill}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Stem & base */}
      <Path
        d="M12.5 16.5h3v3.5h-3v-3.5ZM9.5 21.5a1.5 1.5 0 0 1 1.5-1.5h6a1.5 1.5 0 0 1 1.5 1.5V23h-9v-1.5Z"
        fill={fill}
      />
      {/* Subtle star accent inside the cup */}
      <Path
        d="M14 6.6l.85 1.75 1.95.28-1.4 1.37.33 1.93L14 11l-1.73.93.33-1.93-1.4-1.37 1.95-.28L14 6.6Z"
        fill={accent}
      />
    </Svg>
  );
}

function ConfettiPiece({
  piece,
  color,
  progress,
}: {
  piece: ConfettiPieceSpec;
  color: string;
  progress: SharedValue<number>;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    'worklet';
    const raw = (progress.value - piece.delayRatio) / (1 - piece.delayRatio);
    const t = raw < 0 ? 0 : raw > 1 ? 1 : raw;
    const burst = 1 - (1 - t) * (1 - t);
    const translateX = piece.dx * burst;
    const translateY = piece.dy * burst + piece.fallY * t * t;
    const rotate = `${piece.rotateDeg * t}deg`;
    const opacity = t === 0 ? 0 : t < 0.65 ? 1 : Math.max(0, 1 - (t - 0.65) / 0.35);
    const scale = t < 0.15 ? 0.35 + (t / 0.15) * 0.65 : 1 - t * 0.25;
    return {
      opacity,
      transform: [{ translateX }, { translateY }, { rotate }, { scale }],
    };
  });

  return (
    <Animated.View
      testID={`pr-confetti-piece-${piece.id}`}
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          width: piece.width,
          height: piece.height,
          borderRadius: piece.shape === 'dot' ? piece.width / 2 : 1.5,
          backgroundColor: color,
        },
        animatedStyle,
      ]}
    />
  );
}

/** «Ny personlig rekord»: celebratory card that does not block taps, announces to screen readers, and fades out. */
export function PrNotice({ notice, onDismiss, ms = PR_NOTICE_MS }: Props) {
  const { t, i18n } = useTranslation('workout');
  const { weightUnit } = usePreferences().preferences;
  const { scheme, colors, heatSteps } = useTheme();
  const reducedMotion = useReducedMotion();

  const palette = useMemo(() => prCelebrationPalette(scheme, colors, heatSteps), [scheme, colors, heatSteps]);
  const styles = useMemo(() => createStyles(scheme, colors, palette), [scheme, colors, palette]);

  const triggerKey = `${notice.setId}:${notice.weightKg ?? ''}:${notice.reps ?? ''}:${notice.exerciseName}`;

  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const extraKg = notice.weightKg !== null && notice.weightKg > 0 ? notice.weightKg : null;
  const weight =
    extraKg !== null ? `${number.format(kgToDisplayWeight(extraKg, weightUnit))} ${weightUnit}` : t('pr.noWeight');
  // A bodyweight set without extra weight is a record on reps alone (#120).
  let detail = weight;
  if (notice.reps !== null) {
    detail = extraKg !== null ? t('pr.set', { weight, reps: notice.reps }) : t('pr.repsOnly', { reps: notice.reps });
  }
  let title = t('pr.title');
  if (notice.kind === 'top_weight') title = t('pr.topWeight');
  else if (notice.kind === 'most_reps_at_weight') title = t('pr.repsAtWeight', { weight });
  else if (notice.kind === 'most_reps_without_weight') title = t('pr.mostReps');
  else if (notice.kind === 'best_e1rm' && notice.e1rmKg !== undefined) {
    const e1rm = `${number.format(kgToDisplayWeight(notice.e1rmKg, weightUnit))} ${weightUnit}`;
    title = t('pr.bestE1rm', { weight: e1rm });
  }
  const message = t('pr.notice', { title, name: notice.exerciseName, set: detail });

  const cardScale = useSharedValue(reducedMotion ? 1 : 0.84);
  const cardTranslateY = useSharedValue(reducedMotion ? 0 : -22);
  const cardOpacity = useSharedValue(reducedMotion ? 1 : 0);
  const trophyScale = useSharedValue(1);
  const glintProgress = useSharedValue(0);
  const confettiProgress = useSharedValue(0);

  useEffect(() => {
    const timer = setTimeout(onDismiss, ms);
    return () => clearTimeout(timer);
  }, [triggerKey, onDismiss, ms]);

  // Android does not always read a live region that was just mounted, so announce it explicitly.
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(message);
  }, [triggerKey]); // eslint-disable-line react-hooks/exhaustive-deps -- once per new PR set

  useEffect(() => {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [triggerKey]);

  useEffect(() => {
    cancelAnimation(cardScale);
    cancelAnimation(cardTranslateY);
    cancelAnimation(cardOpacity);
    cancelAnimation(trophyScale);
    cancelAnimation(glintProgress);
    cancelAnimation(confettiProgress);

    if (reducedMotion) {
      cardScale.value = 1;
      cardTranslateY.value = 0;
      cardOpacity.value = 1;
      trophyScale.value = 1;
      glintProgress.value = 0;
      confettiProgress.value = 0;
      return;
    }

    const enterOpacityMs = 180;
    const exitDelayMs = Math.max(0, ms - PR_EXIT_MS - enterOpacityMs);

    cardScale.value = 0.84;
    cardScale.value = withSpring(1, { damping: 14, stiffness: 230, mass: 0.85 });

    cardTranslateY.value = -22;
    cardTranslateY.value = withSpring(0, { damping: 16, stiffness: 220, mass: 0.9 });

    cardOpacity.value = 0;
    cardOpacity.value = withSequence(
      withTiming(1, { duration: enterOpacityMs, easing: Easing.out(Easing.quad) }),
      withDelay(exitDelayMs, withTiming(0, { duration: PR_EXIT_MS, easing: Easing.in(Easing.quad) })),
    );

    trophyScale.value = 0.86;
    trophyScale.value = withDelay(
      100,
      withSequence(
        withSpring(1.14, { damping: 10, stiffness: 260 }),
        withSpring(1, { damping: 14, stiffness: 220 }),
      ),
    );

    glintProgress.value = 0;
    glintProgress.value = withDelay(
      PR_GLINT_DELAY_MS,
      withTiming(1, { duration: PR_GLINT_DURATION_MS, easing: Easing.inOut(Easing.quad) }),
    );

    confettiProgress.value = 0;
    confettiProgress.value = withDelay(
      PR_CONFETTI_DELAY_MS,
      withTiming(1, { duration: PR_CONFETTI_DURATION_MS, easing: Easing.linear }),
    );

    return () => {
      cancelAnimation(cardScale);
      cancelAnimation(cardTranslateY);
      cancelAnimation(cardOpacity);
      cancelAnimation(trophyScale);
      cancelAnimation(glintProgress);
      cancelAnimation(confettiProgress);
    };
  }, [triggerKey, ms, reducedMotion, cardScale, cardTranslateY, cardOpacity, trophyScale, glintProgress, confettiProgress]);

  const cardAnimatedStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      opacity: cardOpacity.value,
      transform: [{ translateY: cardTranslateY.value }, { scale: cardScale.value }],
    };
  });

  const trophyAnimatedStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      transform: [{ scale: trophyScale.value }],
    };
  });

  const glintAnimatedStyle = useAnimatedStyle(() => {
    'worklet';
    const t = glintProgress.value;
    const opacity = t <= 0 || t >= 1 ? 0 : t < 0.5 ? t * 2 : (1 - t) * 2;
    const translateX = -44 + t * 88;
    return {
      opacity,
      transform: [{ translateX }, { rotate: '22deg' }],
    };
  });

  return (
    <Animated.View
      testID="pr-notice"
      style={[styles.card, cardAnimatedStyle]}
      accessible
      accessibilityRole="alert"
      accessibilityLabel={message}
      pointerEvents="none"
    >
      {/* Keeps exact combined text available for screen readers and existing tests. */}
      <Text style={styles.srOnly}>{message}</Text>

      <View style={styles.iconAnchor} pointerEvents="none">
        {!reducedMotion ? (
          <View testID="pr-confetti" style={styles.confettiOrigin} pointerEvents="none">
            {CONFETTI_PIECES.map((piece) => (
              <ConfettiPiece
                key={piece.id}
                piece={piece}
                color={palette.confetti[piece.colorIndex] ?? palette.confetti[0]}
                progress={confettiProgress}
              />
            ))}
          </View>
        ) : null}

        <Animated.View style={[styles.medallion, trophyAnimatedStyle]} pointerEvents="none">
          <TrophySvg fill={palette.trophyFill} accent={palette.trophyAccent} />
          {!reducedMotion ? (
            <Animated.View testID="pr-trophy-glint" style={[styles.glint, glintAnimatedStyle]} pointerEvents="none" />
          ) : null}
        </Animated.View>
      </View>

      <View style={styles.content} pointerEvents="none">
        <View style={styles.eyebrowRow}>
          <View style={styles.tag}>
            <Text style={styles.tagText}>{t('set.pr')}</Text>
          </View>
          <Text style={styles.eyebrow} numberOfLines={1} ellipsizeMode="tail">
            {title}
          </Text>
        </View>
        <Text testID="pr-notice-exercise" style={styles.exerciseName} numberOfLines={1} ellipsizeMode="tail">
          {notice.exerciseName}
        </Text>
        <Text
          testID="pr-notice-result"
          style={styles.result}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {detail}
        </Text>
      </View>
    </Animated.View>
  );
}

const createStyles = (scheme: ResolvedScheme, colors: ThemeColors, palette: PrCelebrationPalette) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginHorizontal: 12,
      paddingVertical: 12,
      paddingHorizontal: 14,
      borderRadius: radius.lg,
      backgroundColor: palette.cardBackground,
      borderWidth: 1,
      borderColor: palette.cardBorder,
      overflow: 'visible',
      shadowColor: colors.shadow,
      shadowOpacity: scheme === 'dark' ? 0.45 : 0.22,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
    },
    srOnly: {
      position: 'absolute',
      width: 1,
      height: 1,
      opacity: 0,
      overflow: 'hidden',
    },
    iconAnchor: {
      width: 50,
      height: 50,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'visible',
    },
    confettiOrigin: {
      position: 'absolute',
      left: 25,
      top: 25,
      width: 0,
      height: 0,
      overflow: 'visible',
    },
    medallion: {
      width: 50,
      height: 50,
      borderRadius: 14,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.medallionBackground,
      borderWidth: 1,
      borderColor: palette.medallionBorder,
      overflow: 'hidden',
    },
    glint: {
      position: 'absolute',
      top: -12,
      bottom: -12,
      width: 16,
      backgroundColor: palette.glintColor,
    },
    content: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    eyebrowRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    tag: {
      paddingHorizontal: 6,
      paddingVertical: 1.5,
      borderRadius: 5,
      backgroundColor: palette.badgeBackground,
    },
    tagText: {
      color: palette.badgeText,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 0.4,
    },
    eyebrow: {
      flex: 1,
      color: palette.eyebrowText,
      fontSize: 12,
      fontWeight: '700',
    },
    exerciseName: {
      color: palette.exerciseText,
      fontSize: 17,
      fontWeight: '700',
    },
    result: {
      color: palette.resultText,
      fontSize: 22,
      fontWeight: '800',
      fontVariant: ['tabular-nums'],
    },
  });
