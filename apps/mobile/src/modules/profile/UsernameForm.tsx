/** The field for choosing a username, in Settings (#255) and on Home for someone who has none (#358). */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { supabase } from '@/lib/supabase';
import { radius, useTheme } from '@/lib/theme';
import { Button } from '@/lib/ui';
import { AUTH_ERRORS, chooseUsername, USERNAME_MAX_LENGTH } from '@/modules/auth';

export function useUsernameMessage() {
  const { t } = useTranslation('auth');
  return (code: string) => {
    if (code === AUTH_ERRORS.usernameTaken.code) return t('errors.usernameTaken');
    if (code === AUTH_ERRORS.usernameInvalid.code) return t('errors.usernameInvalid');
    if (code === AUTH_ERRORS.usernameNetwork.code) return t('errors.network');
    return t('errors.unknown', { code });
  };
}

export function UsernameForm({ userId, onSaved }: { userId: string; onSaved: (username: string | null) => void }) {
  const { t } = useTranslation('auth');
  const { colors } = useTheme();
  const message = useUsernameMessage();
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  async function save() {
    if (busy) return;
    setBusy(true);
    setErrorCode(null);
    const result = await chooseUsername(supabase, userId, draft);
    setBusy(false);
    if (result.ok) onSaved(result.value);
    else setErrorCode(result.code);
  }

  const muted = [styles.text, { color: colors.textMuted }];
  return (
    <View style={styles.group}>
      <Text style={[styles.title, { color: colors.text }]}>{t('chooseUsername')}</Text>
      <Text style={muted}>{t('usernameHint')}</Text>
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.background }]}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        maxLength={USERNAME_MAX_LENGTH}
        placeholder={t('username')}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel={t('username')}
        value={draft}
        onChangeText={(value) => {
          setDraft(value);
          setErrorCode(null);
        }}
        onSubmitEditing={() => void save()}
      />
      {errorCode ? (
        <Text accessibilityRole="alert" style={[styles.text, { color: colors.danger }]}>
          {message(errorCode)}
        </Text>
      ) : null}
      <Button label={t('saveUsername')} onPress={() => void save()} disabled={busy} />
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  title: { fontSize: 15, fontWeight: '600' },
  text: { fontSize: 12, lineHeight: 17 },
  input: { borderWidth: 1, borderRadius: radius.md, padding: 12, fontSize: 16 },
});
