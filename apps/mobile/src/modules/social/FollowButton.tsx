/** «Følg» / «Slutt å følge» on a profile (#7), or withdraw a request to a private one (#8). Shows the server's answer, never a guess; a failure leaves the button as it was. */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Result } from '@/lib/result';
import { spacing, typography, useTheme } from '@/lib/theme';
import { Button } from '@/lib/ui';

import { errorText } from './errorText';
import type { FollowState } from './follows';

interface FollowButtonProps {
  /** The server's last answer. */
  follow: FollowState;
  onChange: (follow: FollowState) => void;
  onFollow: () => Promise<Result<FollowState>>;
  onUnfollow: () => Promise<Result<FollowState>>;
}

const LABELS = { none: 'follow.follow', accepted: 'follow.unfollow', pending: 'follow.withdraw' } as const;

export function FollowButton({ follow, onChange, onFollow, onUnfollow }: FollowButtonProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [failedCode, setFailedCode] = useState<string | null>(null);

  const press = async () => {
    setBusy(true);
    const result = await (follow === 'none' ? onFollow() : onUnfollow());
    setBusy(false);
    setFailedCode(result.ok ? null : result.code);
    if (result.ok) onChange(result.value);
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
          {errorText(t, failedCode)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.compact },
});
