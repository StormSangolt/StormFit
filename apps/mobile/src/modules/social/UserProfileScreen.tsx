/** Another user's profile (#6): name and username, what a private profile means for the user (#8), the follow button (#7), and the workouts and numbers of someone the user follows (#271). */
import { SymbolView } from 'expo-symbols';
import { type ReactElement, type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Result } from '@/lib/result';
import { spacing, typography, useTheme } from '@/lib/theme';
import { Button, EmptyState, ScreenHeader, SegmentedControl } from '@/lib/ui';

import { SOCIAL_ERRORS } from './errors';
import { errorText } from './errorText';
import type { FeedItem } from './feed';
import { FeedRow } from './FeedRow';
import { FollowButton } from './FollowButton';
import type { FollowState, ProfileWithFollow } from './follows';
import { LoadFailed } from './LoadFailed';
import { ProfileAvatar } from './ProfileAvatar';
import { ExerciseStatsRow, ProfileTotals, ProfileWeeks } from './ProfileStats';
import { profileName } from './users';
import type { ExerciseStats } from './userWorkouts';
import { type TrainingLoaders, useUserTraining } from './useUserTraining';

interface UserProfileScreenProps extends TrainingLoaders {
  /** Must keep its identity between renders: a new function loads again. */
  load: () => Promise<Result<ProfileWithFollow>>;
  onFollow: () => Promise<Result<FollowState>>;
  onUnfollow: () => Promise<Result<FollowState>>;
  onOpenWorkout: (workoutId: string) => void;
  onBack: () => void;
}

export function UserProfileScreen({ load, onBack, ...details }: UserProfileScreenProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<ProfileWithFollow> | null>(null);

  useEffect(() => {
    let current = true;
    void load().then((next) => {
      if (current) setResult(next);
    });
    return () => {
      current = false;
    };
  }, [load, attempt]);

  const retry = () => {
    setResult(null);
    setAttempt((n) => n + 1);
  };

  // The profile scrolls by itself: its workouts are a list.
  if (result?.ok) {
    return (
      <ProfileFrame onBack={onBack}>
        <ProfileDetails key={result.value.profile.id} {...result.value} {...details} />
      </ProfileFrame>
    );
  }

  let content;
  if (!result) content = <ActivityIndicator testID="user-profile-loading" color={colors.primary} style={styles.spinner} />;
  else if (result.code === SOCIAL_ERRORS.profileNotFound.code) {
    content = (
      <EmptyState
        testID="user-profile-missing"
        icon={{ ios: 'person.slash', android: 'person_off', web: 'person_off' }}
        title={t('profile.missing')}
      />
    );
  } else content = <LoadFailed code={result.code} onRetry={retry} />;

  return (
    <ProfileFrame onBack={onBack}>
      <ScrollView contentContainerStyle={styles.content}>{content}</ScrollView>
    </ProfileFrame>
  );
}

function ProfileFrame({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.surface }]} edges={['top']}>
      <ScreenHeader title={t('profile.title')} left={<Button label={t('back')} variant="text" size="small" onPress={onBack} />} />
      {children}
    </SafeAreaView>
  );
}

const NOTES = {
  own: 'profile.privateNote',
  none: 'profile.privateNone',
  pending: 'profile.privatePending',
  accepted: 'profile.privateAccepted',
} as const;

type ProfileDetailsProps = ProfileWithFollow & Omit<UserProfileScreenProps, 'load' | 'onBack'>;
type Tab = 'workouts' | 'stats';
type Row = { workout: FeedItem } | { exercise: ExerciseStats };

function ProfileDetails({ profile, follow: loaded, loadWorkouts, loadStats, onFollow, onUnfollow, onOpenWorkout }: ProfileDetailsProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [follow, setFollow] = useState(loaded);
  const [tab, setTab] = useState<Tab>('workouts');
  const { result, more, loadMore, retry } = useUserTraining(follow === 'accepted', { loadWorkouts, loadStats });
  const training = result?.ok ? result.value : null;
  // The profile may have been opened or closed since the request was sent, so the request counts too.
  const showNote = profile.isPrivate || follow === 'pending';
  const name = profileName(profile) ?? t('profile.noName');

  let rows: Row[] = [];
  if (training) {
    rows = tab === 'workouts' ? training.items.map((workout) => ({ workout })) : training.stats.exercises.map((exercise) => ({ exercise }));
  }

  // What takes the place of the workouts when there are none to show.
  let instead: ReactElement | undefined;
  if (follow === 'none' && !profile.isPrivate) instead = <Note text={t('profile.followToSee', { name })} />;
  else if (follow === 'accepted') {
    if (!result) instead = <ActivityIndicator testID="user-training-loading" color={colors.primary} style={styles.spinner} />;
    else if (!result.ok) instead = <LoadFailed code={result.code} onRetry={retry} />;
    else if (result.value.items.length === 0) instead = <Note text={t('profile.noWorkouts')} />;
  }

  const header = (
    <View style={styles.header}>
      <View style={styles.identity}>
        <ProfileAvatar profile={profile} size={64} />
        <View style={styles.names}>
          <Text style={[typography.title, { color: colors.text }]}>{name}</Text>
          {profile.displayName && profile.username ? (
            <Text style={[typography.body, { color: colors.textMuted }]}>@{profile.username}</Text>
          ) : null}
        </View>
      </View>
      {showNote ? (
        <View testID="user-profile-private" style={styles.private}>
          <SymbolView name={{ ios: 'lock', android: 'lock', web: 'lock' }} tintColor={colors.textMuted} size={18} />
          <Text style={[typography.caption, styles.privateText, { color: colors.textMuted }]}>{t(NOTES[follow ?? 'own'])}</Text>
        </View>
      ) : null}
      {follow ? (
        <FollowButton follow={follow} onChange={setFollow} onFollow={onFollow} onUnfollow={onUnfollow} />
      ) : null}
      {training && training.items.length > 0 ? (
        <>
          <ProfileTotals stats={training.stats} />
          <SegmentedControl
            testID="user-tabs"
            value={tab}
            onChange={setTab}
            options={[
              { value: 'workouts', label: t('stats.tabWorkouts') },
              { value: 'stats', label: t('stats.tabStats') },
            ]}
          />
          {tab === 'stats' ? <ProfileWeeks weeks={training.stats.weeks} exercises={training.stats.exercises} /> : null}
        </>
      ) : null}
    </View>
  );

  return (
    <FlatList<Row>
      testID="user-profile"
      contentContainerStyle={styles.list}
      data={rows}
      keyExtractor={(row) => ('workout' in row ? row.workout.workoutId : row.exercise.exerciseId)}
      renderItem={({ item: row, index }) =>
        'workout' in row ? (
          <FeedRow item={row.workout} first={index === 0} onOpenWorkout={onOpenWorkout} />
        ) : (
          <ExerciseStatsRow exercise={row.exercise} first={index === 0} />
        )
      }
      ListHeaderComponent={header}
      ListEmptyComponent={instead}
      ListFooterComponent={
        tab === 'workouts' && training?.next ? (
          <View style={styles.more}>
            {more.failedCode ? (
              <>
                <Note text={errorText(t, more.failedCode)} />
                <Button testID="user-more-retry" label={t('error.retry', { ns: 'common' })} variant="text" size="small" onPress={() => void loadMore()} />
              </>
            ) : more.loading ? (
              <ActivityIndicator testID="user-more-loading" color={colors.primary} />
            ) : null}
          </View>
        ) : undefined
      }
      // After a failure only the button tries again, not every small scroll.
      onEndReached={() => {
        if (tab === 'workouts' && !more.failedCode) void loadMore();
      }}
    />
  );
}

function Note({ text }: { text: string }) {
  const { colors } = useTheme();
  return <Text style={[typography.caption, styles.note, { color: colors.textMuted }]}>{text}</Text>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.screen, gap: spacing.section },
  list: { padding: spacing.screen },
  header: { gap: spacing.section, paddingBottom: spacing.card },
  note: { lineHeight: 20 },
  // The same height while it waits, loads and has failed.
  more: { minHeight: 120, justifyContent: 'center', alignItems: 'center' },
  spinner: { paddingVertical: spacing.section },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  names: { flex: 1, gap: 2 },
  private: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // Room for two lines, so the button stays when the text changes.
  privateText: { flex: 1, lineHeight: 20, minHeight: 40 },
});
