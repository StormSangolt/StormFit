/** Another user's profile (#6): name and username, what a private profile means for the user (#8), and the follow button (#7). */
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Result } from '@/lib/result';
import { spacing, typography, useTheme } from '@/lib/theme';
import { Button, EmptyState, ScreenHeader } from '@/lib/ui';

import { SOCIAL_ERRORS } from './errors';
import { FollowButton } from './FollowButton';
import type { FollowState, ProfileWithFollow } from './follows';
import { LoadFailed } from './LoadFailed';
import { ProfileAvatar } from './ProfileAvatar';
import { profileName } from './users';

interface UserProfileScreenProps {
  /** Must keep its identity between renders: a new function loads again. */
  load: () => Promise<Result<ProfileWithFollow>>;
  onFollow: () => Promise<Result<FollowState>>;
  onUnfollow: () => Promise<Result<FollowState>>;
  onBack: () => void;
}

export function UserProfileScreen({ load, onFollow, onUnfollow, onBack }: UserProfileScreenProps) {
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

  let content;
  if (!result) content = <ActivityIndicator testID="user-profile-loading" color={colors.primary} style={styles.spinner} />;
  else if (result.ok) content = <ProfileDetails key={result.value.profile.id} {...result.value} onFollow={onFollow} onUnfollow={onUnfollow} />;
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
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.surface }]} edges={['top']}>
      <ScreenHeader title={t('profile.title')} left={<Button label={t('back')} variant="text" size="small" onPress={onBack} />} />
      <ScrollView contentContainerStyle={styles.content}>{content}</ScrollView>
    </SafeAreaView>
  );
}

const NOTES = {
  own: 'profile.privateNote',
  none: 'profile.privateNone',
  pending: 'profile.privatePending',
  accepted: 'profile.privateAccepted',
} as const;

type ProfileDetailsProps = ProfileWithFollow & Pick<UserProfileScreenProps, 'onFollow' | 'onUnfollow'>;

function ProfileDetails({ profile, follow: loaded, onFollow, onUnfollow }: ProfileDetailsProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [follow, setFollow] = useState(loaded);
  // The profile may have been opened or closed since the request was sent, so the request counts too.
  const showNote = profile.isPrivate || follow === 'pending';
  return (
    <>
      <View style={styles.identity}>
        <ProfileAvatar profile={profile} size={64} />
        <View style={styles.names}>
          <Text style={[typography.title, { color: colors.text }]}>{profileName(profile) ?? t('profile.noName')}</Text>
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
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.screen, gap: spacing.section },
  spinner: { paddingVertical: spacing.section },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  names: { flex: 1, gap: 2 },
  private: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // Room for two lines, so the button stays when the text changes.
  privateText: { flex: 1, lineHeight: 20, minHeight: 40 },
});
