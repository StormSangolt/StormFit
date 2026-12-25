/** One workout in the feed (#11): the person opens the profile, the rest opens the workout (#270). */
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { spacing, TOUCH_TARGET, useTheme } from '@/lib/theme';
import { PRESSED } from '@/lib/ui';

import type { FeedItem } from './feed';
import { FeedAuthor, FeedDate, FeedExercises, FeedSummary } from './FeedHeading';
import { profileName } from './users';

interface FeedRowProps {
  item: FeedItem;
  /** The first row has no line above it. */
  first: boolean;
  /** Leave out on the person's own profile: the row then starts with the date. */
  onOpenUser?: (userId: string) => void;
  onOpenWorkout: (workoutId: string) => void;
}

export function FeedRow({ item, first, onOpenUser, onOpenWorkout }: FeedRowProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  return (
    <View testID={`feed-${item.workoutId}`} style={[styles.row, first ? styles.first : [styles.divided, { borderTopColor: colors.border }]]}>
      {onOpenUser ? <FeedAuthor item={item} onOpenUser={onOpenUser} /> : null}
      {/* Beside the person, not around it: a button inside a button cannot be reached with a screen reader. */}
      <Pressable
        testID={`feed-open-${item.workoutId}`}
        accessibilityRole="button"
        accessibilityHint={t('feed.openWorkout', { name: profileName(item.author) ?? t('profile.noName') })}
        onPress={() => onOpenWorkout(item.workoutId)}
        style={({ pressed }) => [styles.workout, onOpenUser ? styles.belowAuthor : null, pressed && styles.pressed]}
      >
        {onOpenUser ? null : <FeedDate item={item} />}
        <FeedSummary item={item} />
        <FeedExercises item={item} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // The space around the workout is part of what can be pressed.
  row: { paddingTop: spacing.card },
  first: { paddingTop: 0 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  workout: { gap: spacing.compact, minHeight: TOUCH_TARGET, paddingBottom: spacing.card },
  belowAuthor: { paddingTop: spacing.compact },
  pressed: PRESSED,
});
