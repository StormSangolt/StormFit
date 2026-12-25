/** Card for one finished workout in the history list, with its sync status. */
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { usePreferences } from '@/lib/preferences';
import { radius, spacing, useTheme } from '@/lib/theme';
import { confirm, PressableScale } from '@/lib/ui';
import { kgToDisplayVolume } from '@/lib/weight';
import { ExerciseArtwork } from '@/modules/exercises';

import { formatElapsed } from './format';
import type { WorkoutView } from './storage';
import { summarizeWorkout } from './summary';

interface Props {
  workout: WorkoutView;
  onDelete: (workoutId: string) => void;
  /** Opens the saved workout detail view when the card is tapped. */
  onPress?: (workoutId: string) => void;
  /** Sync problem badge: only when the server rejected a change or it has waited too long. Nothing when sync is fine. */
  syncStatus?: 'stale' | 'failed';
  /** Not in Hevy yet (#22): `waiting` is tried again by itself. Hidden while the workout has a problem of its own. */
  hevyStatus?: 'waiting' | 'failed';
}

/** One saved workout: date, duration, volume and exercises. Tap to inspect; trash button deletes after a confirm. */
export function WorkoutHistoryCard({ workout: w, onDelete, onPress, syncStatus, hevyStatus }: Props) {
  const { t, i18n } = useTranslation('workout');
  const { colors } = useTheme();
  const { weightUnit } = usePreferences().preferences;
  const date = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const s = summarizeWorkout(w, w.endedAt ?? w.startedAt);
  const displayVolume = kgToDisplayVolume(s.volumeKg, weightUnit);
  const confirmDelete = () =>
    void confirm({
      title: t('history.deleteTitle'),
      message: t('history.deleteMessage', { date: date.format(w.startedAt) }),
      confirmLabel: t('history.delete'),
      cancelLabel: t('set.cancel'),
      destructive: true,
    }).then((confirmed) => {
      if (confirmed) onDelete(w.id);
    });

  // One badge: until the workout is on our server, it cannot be in Hevy either.
  const badge = syncStatus ? t(`history.sync.${syncStatus}`) : hevyStatus ? t(`history.hevy.${hevyStatus}`) : null;
  const badgeFailed = (syncStatus ?? hevyStatus) === 'failed';
  const syncBg = badgeFailed ? colors.dangerSoft : colors.primarySoft;
  const syncColor = badgeFailed ? colors.danger : colors.primary;

  return (
    <PressableScale
      testID={`workout-card-${w.id}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: colors.surface, borderColor: colors.border },
        onPress && pressed && styles.cardPressed,
      ]}
      onPress={onPress ? () => onPress(w.id) : undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <View style={styles.header}>
        <View style={styles.heading}>
          {w.title ? <Text style={[styles.title, { color: colors.text }]}>{w.title}</Text> : null}
          <Text style={w.title ? [styles.dateSub, { color: colors.textMuted }] : [styles.date, { color: colors.text }]}>
            {date.format(w.startedAt)}
          </Text>
        </View>
        {badge ? (
          <View style={[styles.syncBadge, { backgroundColor: syncBg }]}>
            <Text style={[styles.syncText, { color: syncColor }]}>{badge}</Text>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('history.deleteLabel', { date: date.format(w.startedAt) })}
          onPress={confirmDelete}
          hitSlop={8}
          style={({ pressed }) => [styles.deleteButton, pressed && { backgroundColor: colors.neutral }]}
        >
          <SymbolView name={{ ios: 'trash', android: 'delete', web: 'delete' }} tintColor={colors.textMuted} size={20} />
        </Pressable>
      </View>
      {w.notes ? <Text style={[styles.workoutNote, { color: colors.text }]}>{w.notes}</Text> : null}
      <Text style={[styles.stats, { color: colors.primary }]}>
        {t('history.stats', {
          duration: formatElapsed(new Date(0), new Date(s.durationS * 1000)),
          volume: number.format(displayVolume),
          unit: weightUnit,
          count: s.workingSets,
        })}
      </Text>
      <View style={styles.exerciseList}>
        {w.exercises.map((e) => (
          <View key={e.id} style={styles.exerciseBlock}>
            <View style={styles.exerciseLine}>
              <ExerciseArtwork {...e.artwork} size={28} />
              <Text style={[styles.exercises, styles.exerciseLineText, { color: colors.textMuted }]}>{`${e.sets.length} × ${e.name}`}</Text>
            </View>
            {e.notes ? <Text style={[styles.exerciseNote, { color: colors.textMuted }]}>{e.notes}</Text> : null}
          </View>
        ))}
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.card, borderRadius: radius.lg, borderWidth: 1, gap: 6 },
  cardPressed: { opacity: 0.82 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: '700' },
  date: { fontSize: 16, fontWeight: '700' },
  dateSub: { fontSize: 12, fontWeight: '500' },
  workoutNote: { fontSize: 14, lineHeight: 20 },
  syncBadge: { paddingVertical: 3, paddingHorizontal: 8, borderRadius: radius.pill },
  syncText: { fontSize: 11, fontWeight: '700' },
  // 36 pt plus hitSlop 8 on each side gives a 52 pt tap area without a big button.
  deleteButton: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', marginRight: -6 },
  stats: { fontSize: 13, fontWeight: '600' },
  exerciseList: { marginTop: 2, gap: 3 },
  exerciseBlock: { gap: 1 },
  exerciseLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  exerciseLineText: { flex: 1 },
  exercises: { lineHeight: 20 },
  exerciseNote: { fontSize: 12, fontStyle: 'italic', paddingLeft: 10 },
});
