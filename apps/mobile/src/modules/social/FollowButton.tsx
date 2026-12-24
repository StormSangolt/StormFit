/** «Følg» / «Slutt å følge» on a profile (#7). Shows the server's answer, never a guess; a failure leaves the button as it was. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Result } from '@/lib/result';
import { spacing, typography, useTheme } from '@/lib/theme';
import { Button } from '@/lib/ui';

import { SOCIAL_ERRORS } from './errors';
import type { FollowState } from './follows';

interface FollowButtonProps {
  /** What the server said when the profile was loaded. */
  initial: FollowState;
  isPrivate: boolean;
  onFollow: () => Promise<Result<FollowState>>;
  onUnfollow: () => Promise<Result<FollowState>>;
}

const LABELS = { none: 'follow.follow', accepted: 'follow.unfollow', pending: 'follow.withdraw' } as const;

export function FollowButton({ initial, isPrivate, onFollow, onUnfollow }: FollowButtonProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [follow, setFollow] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failedCode, setFailedCode] = useState<string | null>(null);

  // Nobody can accept a request until #8, so a private profile offers no new one.
  if (isPrivate && follow === 'none') return null;

  const press = async () => {
    setBusy(true);
    const result = await (follow === 'none' ? onFollow() : onUnfollow());
    setBusy(false);
    setFailedCode(result.ok ? null : result.code);
    if (result.ok) setFollow(result.value);
  };

  return (
    <View style={styles.container}>
      <Button
        testID="user-follow"
        label={t(LABELS[follow])}
        variant={follow === 'none' ? 'filled' : 'text'}
        disabled={busy}
        onPress={() => void press()}
      />
      {failedCode ? (
        <Text testID="user-follow-error" accessibilityLiveRegion="polite" style={[typography.caption, { color: colors.danger }]}>
          {failedCode === SOCIAL_ERRORS.network.code
            ? `${t('offline.title')}. ${t('offline.description')}`
            : t('follow.failed')}
          {`\n${t('error.code', { ns: 'common', code: failedCode })}`}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.compact },
});
