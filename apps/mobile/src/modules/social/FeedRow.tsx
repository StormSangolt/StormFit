/** One workout in the feed (#11): who and when, the note, duration, volume and sets, and the exercises. */
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { spacing, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { kgToDisplayVolume } from '@/lib/weight';

import type { FeedItem } from './feed';
import { ProfileAvatar } from './ProfileAvatar';
import { profileName } from './users';

interface FeedRowProps {
  item: FeedItem;
  /** The first row has no line above it. */
  first: boolean;
  onOpenUser: (userId: string) => void;
}

export function FeedRow({ item, first, onOpenUser }: FeedRowProps) {
  const { t, i18n } = useTranslation('social');
  const { colors } = useTheme();
  const { weightUnit } = usePreferences().preferences;
  const name = profileName(item.author) ?? t('profile.noName');
  const date = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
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
    <View testID={`feed-${item.workoutId}`} style={[styles.row, first ? styles.first : [styles.divided, { borderTopColor: colors.border }]]}>
      <Pressable
        testID={`feed-user-${item.workoutId}`}
        accessibilityRole="button"
        accessibilityLabel={`${t('feed.openProfile', { name })}, ${date.format(item.endedAt)}`}
        onPress={() => onOpenUser(item.author.id)}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        <ProfileAvatar profile={item.author} size={40} />
        <View style={styles.heading}>
          <Text style={[typography.body, styles.name, { color: colors.text }]}>{name}</Text>
          <Text style={[typography.caption, { color: colors.textMuted }]}>{date.format(item.endedAt)}</Text>
        </View>
      </Pressable>
      {item.notes ? <Text style={[typography.body, { color: colors.text }]}>{item.notes}</Text> : null}
      <Text style={[typography.caption, styles.stats, { color: colors.text }]}>{stats.filter(Boolean).join(' · ')}</Text>
      {item.exercises.length > 0 ? (
        <View style={styles.exercises}>
          {item.exercises.map((exercise, index) => (
            // The same exercise can be in a workout twice.
            <Text key={index} style={[typography.caption, { color: colors.textMuted }]}>{`${exercise.sets} × ${exercise.name}`}</Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.compact, paddingVertical: spacing.card },
  first: { paddingTop: 0 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: TOUCH_TARGET },
  pressed: { opacity: 0.6 },
  heading: { flex: 1, gap: 2 },
  name: { fontWeight: '500' },
  stats: { fontWeight: '500' },
  exercises: { gap: 2 },
});
