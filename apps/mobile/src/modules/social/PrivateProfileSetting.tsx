/** Settings → Account (#8): the switch for a private profile. Shows what the server stored, never a guess. */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Switch, Text, View } from 'react-native';

import type { Result } from '@/lib/result';
import { useTheme } from '@/lib/theme';
import { Button } from '@/lib/ui';

import { SOCIAL_ERRORS } from './errors';

interface PrivateProfileSettingProps {
  /** Must keep its identity between renders: a new function loads again. */
  load: () => Promise<Result<boolean>>;
  onChange: (isPrivate: boolean) => Promise<Result<boolean>>;
}

export function PrivateProfileSetting({ load, onChange }: PrivateProfileSettingProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  /** null until the server has answered. */
  const [isPrivate, setIsPrivate] = useState<boolean | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failedCode, setFailedCode] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void load().then((result) => {
      if (!current) return;
      if (result.ok) setIsPrivate(result.value);
      setFailedCode(result.ok ? null : result.code);
    });
    return () => {
      current = false;
    };
  }, [load, attempt]);

  const change = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    const result = await onChange(next);
    setFailedCode(result.ok ? null : result.code);
    // The change may have been stored although its answer was lost, and a wrong «private» is worse than a wait.
    const stored = result.ok ? result : await load();
    if (stored.ok) {
      setIsPrivate(stored.value);
      if (stored.value === next) setFailedCode(null);
    } else if (!next) {
      // The profile may be open by now: show «Prøv igjen» instead of a switch that still says private.
      setIsPrivate(null);
    }
    setBusy(false);
  };

  const failedText = failedCode
    ? `${failedCode === SOCIAL_ERRORS.network.code ? t('offline.title') : t('follow.failed')} (${failedCode})`
    : null;

  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text style={[styles.title, { color: colors.text }]}>{t('privacy.title')}</Text>
        {/* The error takes the place of the explanation, so nothing below moves. */}
        <Text
          testID="settings-private-profile-note"
          accessibilityLiveRegion="polite"
          style={[styles.note, { color: failedText ? colors.danger : colors.textMuted }]}
        >
          {failedText ?? t('privacy.note')}
        </Text>
      </View>
      <View style={styles.control}>
        {isPrivate === null && failedCode ? (
          <Button
            testID="settings-private-profile-retry"
            variant="text"
            size="small"
            label={t('error.retry', { ns: 'common' })}
            onPress={() => {
              setFailedCode(null);
              setAttempt((n) => n + 1);
            }}
          />
        ) : (
          <Switch
            testID="settings-private-profile"
            accessibilityLabel={t('privacy.title')}
            value={isPrivate ?? false}
            disabled={isPrivate === null || busy}
            onValueChange={(next) => void change(next)}
            trackColor={{ false: colors.neutral, true: colors.primary }}
          />
        )}
      </View>
    </View>
  );
}

const NOTE_LINE = 17;

// Text sizes as in the other rows of the settings screen.
const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: '600' },
  note: { fontSize: 12, lineHeight: NOTE_LINE, minHeight: 2 * NOTE_LINE },
  control: { minHeight: 44, justifyContent: 'center' },
});
