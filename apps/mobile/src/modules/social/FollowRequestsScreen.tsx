/** «Følgeforespørsler» (#8): who asks to follow the user, with accept and decline. An answered row stays, so nothing moves under the finger. */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Result } from '@/lib/result';
import { spacing, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { Button, EmptyState, ScreenHeader } from '@/lib/ui';

import { errorText } from './errorText';
import type { FollowState } from './follows';
import { LoadFailed } from './LoadFailed';
import { ProfileAvatar } from './ProfileAvatar';
import { profileName, type UserProfile } from './users';

type Answer = (followerId: string) => Promise<Result<FollowState>>;
type Outcome = 'accepted' | 'declined' | 'withdrawn';

interface FollowRequestsScreenProps {
  /** Must keep its identity between renders: a new function loads again. */
  load: () => Promise<Result<UserProfile[]>>;
  onAccept: Answer;
  onDecline: Answer;
  onOpen: (userId: string) => void;
  onBack: () => void;
}

export function FollowRequestsScreen({ load, onAccept, onDecline, onOpen, onBack }: FollowRequestsScreenProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<UserProfile[]> | null>(null);
  const [failedCode, setFailedCode] = useState<string | null>(null);
  // Kept here and not in the row, which a long list may unmount while scrolling.
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});

  useEffect(() => {
    let current = true;
    void load().then((next) => {
      if (current) setResult(next);
    });
    return () => {
      current = false;
    };
  }, [load, attempt]);

  let empty;
  if (!result) empty = <ActivityIndicator testID="follow-requests-loading" color={colors.primary} style={styles.spinner} />;
  else if (result.ok) {
    empty = (
      <EmptyState
        testID="follow-requests-empty"
        icon={{ ios: 'person.badge.plus', android: 'person_add', web: 'person_add' }}
        title={t('requests.empty')}
      />
    );
  } else {
    empty = (
      <LoadFailed
        code={result.code}
        onRetry={() => {
          setResult(null);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.surface }]} edges={['top', 'bottom']}>
      <ScreenHeader title={t('requests.title')} left={<Button label={t('back')} variant="text" size="small" onPress={onBack} />} />
      <FlatList
        style={styles.flex}
        contentContainerStyle={styles.content}
        extraData={outcomes}
        data={result?.ok ? result.value : []}
        keyExtractor={(user) => user.id}
        ListEmptyComponent={empty}
        renderItem={({ item }) => (
          <RequestRow
            profile={item}
            outcome={outcomes[item.id] ?? null}
            onOutcome={(outcome) => setOutcomes((all) => ({ ...all, [item.id]: outcome }))}
            onAccept={onAccept}
            onDecline={onDecline}
            onOpen={onOpen}
            onFailed={setFailedCode}
          />
        )}
      />
      {/* Below the list, so an error does not move the rows. */}
      {failedCode ? (
        <Text
          testID="follow-requests-error"
          accessibilityLiveRegion="polite"
          style={[typography.caption, styles.error, { color: colors.danger }]}
        >
          {errorText(t, failedCode)}
        </Text>
      ) : null}
    </SafeAreaView>
  );
}

interface RequestRowProps extends Pick<FollowRequestsScreenProps, 'onAccept' | 'onDecline' | 'onOpen'> {
  profile: UserProfile;
  /** null until the request is answered. */
  outcome: Outcome | null;
  onOutcome: (outcome: Outcome) => void;
  /** The code of an answer that failed, or null when a new one starts. */
  onFailed: (code: string | null) => void;
}

function RequestRow({ profile, outcome, onOutcome, onAccept, onDecline, onOpen, onFailed }: RequestRowProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const name = profileName(profile) ?? t('profile.noName');

  const answer = async (send: Answer, whenGone: Outcome) => {
    if (busy) return;
    setBusy(true);
    onFailed(null);
    const result = await send(profile.id);
    setBusy(false);
    if (!result.ok) onFailed(result.code);
    else if (result.value === 'accepted') onOutcome('accepted');
    // Still pending: withdrawn and sent again while answering, so the buttons stay.
    else if (result.value === 'none') onOutcome(whenGone);
  };

  return (
    <View testID={`follow-request-${profile.id}`} style={styles.row}>
      <ProfileAvatar profile={profile} size={40} />
      <View style={styles.flex}>
        <Pressable
          accessibilityRole="button"
          onPress={() => onOpen(profile.id)}
          style={({ pressed }) => [styles.name, pressed && styles.pressed]}
        >
          <Text style={[typography.body, styles.nameText, { color: colors.text }]}>{name}</Text>
          {profile.displayName && profile.username ? (
            <Text style={[typography.caption, { color: colors.textMuted }]}>@{profile.username}</Text>
          ) : null}
        </Pressable>
        <View style={styles.actions}>
          {outcome ? (
            <Text accessibilityLiveRegion="polite" style={[typography.label, { color: colors.textMuted }]}>
              {t(`requests.${outcome}`)}
            </Text>
          ) : (
            <>
              <Button
                testID={`follow-accept-${profile.id}`}
                size="small"
                label={t('requests.accept')}
                accessibilityLabel={t('requests.acceptName', { name })}
                disabled={busy}
                onPress={() => void answer(onAccept, 'withdrawn')}
              />
              <Button
                testID={`follow-decline-${profile.id}`}
                size="small"
                variant="text"
                label={t('requests.decline')}
                accessibilityLabel={t('requests.declineName', { name })}
                disabled={busy}
                onPress={() => void answer(onDecline, 'declined')}
              />
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: { padding: spacing.screen, gap: spacing.section },
  spinner: { paddingVertical: spacing.section },
  row: { flexDirection: 'row', gap: 14 },
  name: { minHeight: TOUCH_TARGET, justifyContent: 'center', gap: 2 },
  nameText: { fontWeight: '500' },
  pressed: { opacity: 0.6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 16, minHeight: TOUCH_TARGET },
  error: { paddingHorizontal: spacing.screen, paddingVertical: spacing.compact, lineHeight: 20 },
});
