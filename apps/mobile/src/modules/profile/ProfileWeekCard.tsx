import type { TFunction } from 'i18next';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, type PanGestureConfig, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useDbQuery } from '@/db/useDbQuery';
import { usePreferences } from '@/lib/preferences';
import { radius, spacing, useTheme } from '@/lib/theme';
import { formatVolume } from '@/lib/weight';
import type { RepositoryDeps } from '@/modules/workout';

import { type CurrentWeekSummary, emptyWeekSummary, formatWeekRange, loadWeekSummary, type WeekDayStatus } from './overview';

const WORKOUT_TABLES = ['workouts', 'workout_exercises', 'sets', 'body_measurements'] as const;
const SPRING_CONFIG = {
  damping: 34,
  stiffness: 300,
  mass: 1,
  overshootClamping: true,
} as const;
const SWIPE_VELOCITY_THRESHOLD = 450;
const SWIPE_DISTANCE_RATIO = 0.25;
const MIN_SWIPE_DISTANCE = 60;
const RUBBER_BAND_FACTOR = 0.2;
const RUBBER_BAND_MAX_PX = 36;
const SWIPE_PRESS_GUARD_MS = 250;

interface ProfileWeekCardProps {
  deps: RepositoryDeps;
  userId: string | undefined;
  dayKey: string;
  getNow: () => Date;
  currentWeek: CurrentWeekSummary;
  onOpenCalendar: () => void;
  /** A trained day in the strip was tapped. */
  onOpenDay: (day: WeekDayStatus) => void;
  onPressIn?: () => void;
}

function dateAtWeekOffset(now: Date, offset: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset * 7);
}

function resolveWeekSwipeDelta(translationX: number, velocityX: number, width: number): -1 | 0 | 1 {
  'worklet';
  const threshold = Math.max(MIN_SWIPE_DISTANCE, width * SWIPE_DISTANCE_RATIO);
  if (translationX <= -threshold || velocityX <= -SWIPE_VELOCITY_THRESHOLD) return 1;
  if (translationX >= threshold || velocityX >= SWIPE_VELOCITY_THRESHOLD) return -1;
  return 0;
}

function formatWeekDuration(totalDurationS: number, t: TFunction<'profile'>): string {
  const totalMin = Math.round(totalDurationS / 60);
  if (totalMin < 60) return t('calendar.minutes', { count: totalMin });
  const hours = Math.floor(totalMin / 60);
  const minutes = totalMin % 60;
  return minutes > 0 ? t('calendar.hoursMinutes', { hours, minutes }) : t('calendar.hours', { count: hours });
}

interface WeekBodyProps {
  summary: CurrentWeekSummary;
  weightUnit: 'kg' | 'lbs';
  language: string;
  t: TFunction<'profile'>;
  isActive: boolean;
  /** Only the open week reacts to day taps; neighbours are just pre-rendered. */
  onPressDay?: (day: WeekDayStatus) => void;
}

const WeekBody = memo(function WeekBody({
  summary,
  weightUnit,
  language,
  t,
  isActive,
  onPressDay,
}: WeekBodyProps) {
  const { colors } = useTheme();
  const durationText = formatWeekDuration(summary.totalDurationS, t);

  return (
    <View style={styles.weekBody}>
      <View style={styles.weekDaysRow}>
        {summary.days.map((d) => {
          const circle = (
            <View
              style={[
                styles.weekDayCircle,
                d.trained && { backgroundColor: colors.primary },
                d.isToday && !d.trained && { borderWidth: 1.5, borderColor: colors.primary },
              ]}
            >
              <Text
                style={[
                  styles.weekDayNum,
                  { color: d.trained ? colors.onPrimary : d.isToday ? colors.text : colors.textMuted },
                  (d.trained || d.isToday) && styles.weekDayBold,
                ]}
              >
                {d.dayNumber}
              </Text>
            </View>
          );
          if (!d.trained || !onPressDay) {
            return (
              <View key={d.dayNumber} style={styles.weekDayCell}>
                {circle}
              </View>
            );
          }
          // The whole column is the target, with no hitSlop, so it never reaches into the next day.
          return (
            <Pressable
              key={d.dayNumber}
              testID={`profile-week-day-${d.dayNumber}`}
              accessibilityRole="button"
              accessibilityLabel={t('overview.openDay', {
                count: d.workoutIds.length,
                date: d.date.toLocaleDateString(language, { weekday: 'long', day: 'numeric', month: 'long' }),
              })}
              onPress={(event) => {
                event.stopPropagation();
                onPressDay(d);
              }}
              style={({ pressed }) => [styles.weekDayCell, pressed && styles.pressed]}
            >
              {circle}
            </Pressable>
          );
        })}
      </View>
      <View
        style={[styles.weekStatsRow, { borderTopColor: colors.border }]}
        testID={isActive ? 'profile-week-stats' : undefined}
      >
        <Text style={[styles.weekStatText, { color: colors.textMuted }]}>
          {t('calendar.workoutCount', { count: summary.workoutCount })}
        </Text>
        <Text style={[styles.weekStatText, { color: colors.textMuted }]}>{durationText}</Text>
        <Text style={[styles.weekStatText, { color: colors.textMuted }]}>
          {formatVolume(summary.totalVolumeKg, weightUnit, language)}
        </Text>
        <Text style={[styles.weekStatText, { color: colors.textMuted }]}>
          {t('overview.setsCount', { count: summary.workingSets })}
        </Text>
      </View>
    </View>
  );
});

/**
 * «This week» summary card on Profile. Runs horizontal pan tracking and spring settling
 * directly on the UI thread in pixel coordinates, while keeping per-week summaries cached
 * synchronously so changing weeks never flashes a stale frame.
 */
export function ProfileWeekCard({
  deps,
  userId,
  dayKey,
  getNow,
  currentWeek,
  onOpenCalendar,
  onOpenDay,
  onPressIn,
}: ProfileWeekCardProps) {
  const { t, i18n } = useTranslation('profile');
  const { colors } = useTheme();
  const { weightUnit } = usePreferences().preferences;

  const [weekOffset, setWeekOffset] = useState(0);
  const [previewDelta, setPreviewDelta] = useState<-1 | 0 | 1>(0);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });

  // Continuous track translation in pixels: week `k` sits at `left: k * width`,
  // so showing week `k` corresponds to `trackX = -k * width`.
  const trackX = useSharedValue(0);
  const dragStartX = useSharedValue(0);
  const draggingSV = useSharedValue(false);
  const offsetSV = useSharedValue(0);
  const widthSV = useSharedValue(0);
  const previewSV = useSharedValue<-1 | 0 | 1>(0);

  const isSwipingRef = useRef(false);
  const suppressPressUntilRef = useRef(0);

  // Changes whenever workouts/sets change in SQLite so the synchronous read below refreshes.
  const dbRevision = useDbQuery(() => Symbol(), [userId, dayKey], WORKOUT_TABLES);

  // Synchronous read keyed on `weekOffset` + `dbRevision` so the very first render after
  // `setWeekOffset` already has exact week summaries (no stale 1-frame double-render).
  const weekWindow = useMemo(() => {
    const loadForOffset = (offset: number): CurrentWeekSummary => {
      if (offset === 0) return currentWeek;
      const now = getNow();
      const target = dateAtWeekOffset(now, offset);
      return userId ? loadWeekSummary(deps.db, userId, target, now) : emptyWeekSummary(target, now);
    };
    return {
      prev: loadForOffset(weekOffset - 1),
      active: loadForOffset(weekOffset),
      next: weekOffset < 0 ? loadForOffset(weekOffset + 1) : null,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deps.db, userId, dayKey, weekOffset, currentWeek, dbRevision]);

  const weekdayLetters = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'narrow' });
    // 2026-01-05 is a Monday.
    return Array.from({ length: 7 }, (_, i) => fmt.format(new Date(2026, 0, 5 + i)).toUpperCase());
  }, [i18n.language]);

  const onSwipeActivate = useCallback(() => {
    isSwipingRef.current = true;
  }, []);

  const onSwipeDeactivate = useCallback((targetOffset: number, moved: boolean) => {
    const wasSwiping = isSwipingRef.current;
    isSwipingRef.current = false;
    if (wasSwiping || moved) {
      suppressPressUntilRef.current = Date.now() + SWIPE_PRESS_GUARD_MS;
    }
    setPreviewDelta(0);
    setWeekOffset(targetOffset);
  }, []);

  const stepWeek = (delta: -1 | 1) => {
    // `offsetSV` is written synchronously, so rapid taps compound instead of reading a stale render's `weekOffset`.
    const currentOffset = offsetSV.get();
    if (delta > 0 && currentOffset >= 0) return;
    const targetOffset = Math.min(0, currentOffset + delta);
    offsetSV.set(targetOffset);
    const w = widthSV.get();
    if (w > 0) {
      trackX.set(withSpring(-targetOffset * w, SPRING_CONFIG));
    }
    setWeekOffset(targetOffset);
  };

  const handleViewportLayout = (e: LayoutChangeEvent) => {
    const width = Math.round(e.nativeEvent.layout.width);
    const height = Math.round(e.nativeEvent.layout.height);
    if (width <= 0 || height <= 0) return;
    if (width !== viewport.width) {
      widthSV.set(width);
      trackX.set(-offsetSV.get() * width);
    }
    if (width !== viewport.width || (viewport.height === 0 && height > 0)) {
      setViewport((curr) => ({
        width,
        height: curr.height > 0 ? curr.height : height,
      }));
    }
  };

  const pagerWidth = viewport.width;
  const pagerReady = viewport.width > 0 && viewport.height > 0;

  const trackStyle = useAnimatedStyle(() => {
    'worklet';
    return { transform: [{ translateX: trackX.get() }] };
  });

  // Keep pan config memoized with SharedValues so React re-renders (e.g. preview title
  // updates) never re-register the native gesture handler mid-swipe.
  const panConfig = useMemo<PanGestureConfig>(
    () => ({
      activeOffsetX: [-12, 12],
      failOffsetY: [-15, 15],
      onActivate: () => {
        'worklet';
        draggingSV.set(true);
        dragStartX.set(trackX.get());
        scheduleOnRN(onSwipeActivate);
      },
      onUpdate: (e) => {
        'worklet';
        const w = widthSV.get() > 0 ? widthSV.get() : 300;
        const curOffset = offsetSV.get();
        const anchorX = -curOffset * w;
        const baseX = draggingSV.get() ? dragStartX.get() : anchorX;
        const rawX = baseX + e.translationX;
        let nextX: number;
        if (rawX < 0) {
          nextX = Math.max(-RUBBER_BAND_MAX_PX, rawX * RUBBER_BAND_FACTOR);
        } else {
          const minX = Math.max(0, -(curOffset + 1) * w);
          const maxX = -(curOffset - 1) * w;
          nextX = Math.min(maxX, Math.max(minX, rawX));
        }
        trackX.set(nextX);

        const diffX = nextX - anchorX;
        const nextPreview: -1 | 0 | 1 =
          diffX >= w * 0.5 ? -1 : diffX <= -w * 0.5 && curOffset < 0 ? 1 : 0;
        if (nextPreview !== previewSV.get()) {
          previewSV.set(nextPreview);
          scheduleOnRN(setPreviewDelta, nextPreview);
        }
      },
      onDeactivate: (e) => {
        'worklet';
        draggingSV.set(false);
        const w = widthSV.get() > 0 ? widthSV.get() : 300;
        const curOffset = offsetSV.get();
        const delta = e.canceled ? 0 : resolveWeekSwipeDelta(e.translationX, e.velocityX, w);
        const canStep = delta !== 0 && !(delta > 0 && curOffset >= 0);
        const targetOffset = canStep ? Math.min(0, curOffset + delta) : curOffset;
        const targetX = -targetOffset * w;

        offsetSV.set(targetOffset);
        previewSV.set(0);
        trackX.set(
          withSpring(targetX, {
            ...SPRING_CONFIG,
            velocity: e.velocityX,
          }),
        );
        scheduleOnRN(onSwipeDeactivate, targetOffset, Math.abs(e.translationX) >= 12);
      },
    }),
    [dragStartX, draggingSV, offsetSV, onSwipeActivate, onSwipeDeactivate, previewSV, trackX, widthSV],
  );

  const weekSwipeGesture = usePanGesture(panConfig);

  const weekSummary = weekWindow.active;
  const displayedOffset = Math.min(0, weekOffset + previewDelta);
  const displayedSummary =
    previewDelta === -1 ? weekWindow.prev : previewDelta === 1 && weekWindow.next ? weekWindow.next : weekSummary;
  const weekHeading = formatWeekRange(displayedSummary.days[0]!.date, i18n.language);

  const weekDurationText = formatWeekDuration(weekSummary.totalDurationS, t);

  const handleCardPress = () => {
    if (isSwipingRef.current || Date.now() < suppressPressUntilRef.current) return;
    onOpenCalendar();
  };

  const handleDayPress = (day: WeekDayStatus) => {
    if (isSwipingRef.current || Date.now() < suppressPressUntilRef.current) return;
    onOpenDay(day);
  };

  const pages = pagerReady
    ? [
        { offset: weekOffset - 1, summary: weekWindow.prev, testID: 'profile-week-prev-page' },
        { offset: weekOffset, summary: weekSummary, testID: undefined },
        ...(weekWindow.next
          ? [{ offset: weekOffset + 1, summary: weekWindow.next, testID: 'profile-week-next-page' }]
          : []),
      ]
    : null;

  return (
    <GestureDetector gesture={weekSwipeGesture}>
      <Pressable
        testID="profile-week-card"
        accessibilityRole="button"
        accessibilityLabel={t('overview.weekCardLabel', {
          week:
            weekOffset === 0
              ? t('overview.thisWeek')
              : formatWeekRange(weekSummary.days[0]!.date, i18n.language),
          days:
            weekSummary.days.some((d) => d.trained)
              ? t('overview.trainedDays', {
                  days: weekSummary.days
                    .filter((d) => d.trained)
                    .map((d) => String(d.dayNumber))
                    .join(', '),
                })
              : t('overview.noTrainedDays'),
          workouts: t('calendar.workoutCount', { count: weekSummary.workoutCount }),
          duration: weekDurationText,
          volume: formatVolume(weekSummary.totalVolumeKg, weightUnit, i18n.language),
          sets: t('overview.setsCount', { count: weekSummary.workingSets }),
        })}
        accessibilityHint={t('calendar.openLabel')}
        onPressIn={onPressIn}
        onPress={handleCardPress}
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: colors.surface, borderColor: colors.border },
          pressed && styles.cardPressed,
        ]}
      >
        <View style={styles.weekHeader}>
          <View style={styles.weekNav}>
            <Pressable
              testID="profile-week-prev"
              accessibilityRole="button"
              accessibilityLabel={t('overview.prevWeek')}
              hitSlop={8}
              onPress={(event) => {
                event.stopPropagation();
                stepWeek(-1);
              }}
              style={({ pressed }) => [styles.weekNavButton, pressed && styles.pressed]}
            >
              <Text style={[styles.weekNavChevron, { color: colors.primary }]}>‹</Text>
            </Pressable>
            <View style={styles.weekTitleSlot}>
              <Text
                testID="profile-week-title"
                numberOfLines={1}
                style={[styles.weekTitle, { color: displayedOffset === 0 ? colors.text : colors.textMuted }]}
              >
                {weekHeading}
              </Text>
            </View>
            <Pressable
              testID="profile-week-next"
              accessibilityRole="button"
              accessibilityLabel={t('overview.nextWeek')}
              disabled={weekOffset >= 0}
              accessibilityState={{ disabled: weekOffset >= 0 }}
              hitSlop={8}
              onPress={(event) => {
                event.stopPropagation();
                stepWeek(1);
              }}
              style={({ pressed }) => [
                styles.weekNavButton,
                weekOffset >= 0 && styles.weekNavDisabled,
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.weekNavChevron,
                  { color: weekOffset >= 0 ? colors.textMuted : colors.primary },
                ]}
              >
                ›
              </Text>
            </Pressable>
          </View>
          <Text style={[styles.weekLink, { color: colors.primary }]}>{`${t('calendar.title')} ›`}</Text>
        </View>

        <View style={styles.weekContent}>
          <View style={styles.weekDaysRow}>
            {weekdayLetters.map((letter, idx) => (
              <View key={idx} style={styles.weekDayLetterCell}>
                <Text style={[styles.weekDayLetter, { color: colors.textMuted }]}>{letter}</Text>
              </View>
            ))}
          </View>

          <View
            style={[styles.weekViewport, pagerReady && { height: viewport.height }]}
            onLayout={handleViewportLayout}
            testID="profile-week-swipe-area"
          >
            {pages ? (
              <Animated.View style={[styles.weekTrack, { height: viewport.height }, trackStyle]}>
                {pages.map((page) => (
                  <View
                    key={page.offset}
                    testID={page.testID}
                    style={[styles.weekPage, { left: page.offset * pagerWidth, width: pagerWidth }]}
                  >
                    <WeekBody
                      summary={page.summary}
                      weightUnit={weightUnit}
                      language={i18n.language}
                      t={t}
                      isActive={page.offset === weekOffset}
                      onPressDay={page.offset === weekOffset ? handleDayPress : undefined}
                    />
                  </View>
                ))}
              </Animated.View>
            ) : (
              <WeekBody
                summary={weekSummary}
                weightUnit={weightUnit}
                language={i18n.language}
                t={t}
                isActive
                onPressDay={handleDayPress}
              />
            )}
          </View>
        </View>
      </Pressable>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.card,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: 12,
  },
  cardPressed: { opacity: 0.94 },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  weekNav: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  weekNavButton: {
    minWidth: 26,
    minHeight: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekNavDisabled: { opacity: 0.35 },
  weekNavChevron: { fontSize: 18, fontWeight: '700', lineHeight: 20 },
  weekTitleSlot: { minWidth: 118, alignItems: 'center' },
  weekTitle: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontVariant: ['tabular-nums'],
  },
  weekLink: { fontSize: 12, fontWeight: '700' },
  weekContent: { gap: 4 },
  weekViewport: { overflow: 'hidden' },
  weekTrack: { position: 'relative' },
  weekPage: { position: 'absolute', top: 0 },
  weekBody: { gap: 6 },
  weekDaysRow: { flexDirection: 'row', justifyContent: 'space-between' },
  weekDayCell: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  weekDayLetterCell: { flex: 1, alignItems: 'center' },
  weekDayLetter: { fontSize: 11, fontWeight: '600' },
  weekDayCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekDayNum: { fontSize: 12, fontWeight: '500', fontVariant: ['tabular-nums'] },
  weekDayBold: { fontWeight: '700' },
  weekStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
  },
  weekStatText: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.8 },
});
