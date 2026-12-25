/** Who did a workout and when, and its note and numbers: the same in the feed (#11) and on the opened workout (#270). */
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { PRESSED } from '@/lib/ui';
import { kgToDisplayVolume } from '@/lib/weight';

import type { FeedItem } from './feed';
import { ProfileAvatar } from './ProfileAvatar';
import { profileName } from './users';

function useWorkoutDate(): (date: Date) => string {
  const { i18n } = useTranslation('social');
  const format = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return (date) => format.format(date);
}

/** Heading of a workout where the person is already known: only when it was (#271). */
export function FeedDate({ item }: { item: FeedItem }) {
  const { colors } = useTheme();
  const date = useWorkoutDate();
  return <Text style={[typography.body, styles.name, { color: colors.text }]}>{date(item.endedAt)}</Text>;
}

/** Opens the profile of the person when pressed. */
export function FeedAuthor({ item, onOpenUser }: { item: FeedItem; onOpenUser: (userId: string) => void }) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const name = profileName(item.author) ?? t('profile.noName');
  const date = useWorkoutDate();
  return (
    <Pressable
      testID={`feed-user-${item.workoutId}`}
      accessibilityRole="button"
      accessibilityLabel={`${t('feed.openProfile', { name })}, ${date(item.endedAt)}`}
      onPress={() => onOpenUser(item.author.id)}
      style={({ pressed }) => [styles.author, pressed && styles.pressed]}
    >
      <ProfileAvatar profile={item.author} size={40} />
      <View style={styles.heading}>
        <Text style={[typography.body, styles.name, { color: colors.text }]}>{name}</Text>
        <Text style={[typography.caption, { color: colors.textMuted }]}>{date(item.endedAt)}</Text>
      </View>
    </Pressable>
  );
}

/** The note, and duration, volume and number of sets on one line. */
export function FeedSummary({ item }: { item: FeedItem }) {
  const { t, i18n } = useTranslation('social');
  const { colors } = useTheme();
  const { weightUnit } = usePreferences().preferences;
  // Three digits: the volume is not exact when body weight counts (#259).
  const number = new Intl.NumberFormat(i18n.language, { maximumSignificantDigits: 3 });
  const stats = [
    item.durationMin < 60
      ? t('feed.minutes', { count: item.durationMin })
      : t('feed.hours', { hours: Math.floor(item.durationMin / 60), minutes: item.durationMin % 60 }),
    // Running or stretching has no volume.
    item.volumeKg > 0
      ? t('feed.volume', { volume: number.format(kgToDisplayVolume(item.volumeKg, weightUnit)), unit: weightUnit })
      : null,
    t('feed.sets', { count: item.sets }),
  ];
  return (
    <>
      {item.notes ? <Text style={[typography.body, { color: colors.text }]}>{item.notes}</Text> : null}
      <Text style={[typography.caption, styles.stats, { color: colors.text }]}>{stats.filter(Boolean).join(' · ')}</Text>
    </>
  );
}

/** The exercises with only the number of sets. */
export function FeedExercises({ item }: { item: FeedItem }) {
  const { colors } = useTheme();
  if (item.exercises.length === 0) return null;
  return (
    <View style={styles.exercises}>
      {item.exercises.map((exercise, index) => (
        // The same exercise can be in a workout twice.
        <Text key={index} style={[typography.caption, { color: colors.textMuted }]}>{`${exercise.sets} × ${exercise.name}`}</Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  author: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH_TARGET },
  pressed: PRESSED,
  heading: { flex: 1, gap: 2 },
  name: { fontWeight: '500' },
  stats: { fontWeight: '500' },
  exercises: { gap: 2 },
});
