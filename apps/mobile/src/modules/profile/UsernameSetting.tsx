/** Settings → Account (#255): the user's username, or a field to choose one for accounts made before sign-up asked. */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { Result } from '@/lib/result';
import { supabase } from '@/lib/supabase';
import { radius, useTheme } from '@/lib/theme';
import { Button } from '@/lib/ui';
import { AUTH_ERRORS, chooseUsername, loadUsername, USERNAME_MAX_LENGTH } from '@/modules/auth';

type State = { kind: 'loading' } | { kind: 'failed'; code: string } | { kind: 'ready'; username: string | null };

const toState = (result: Result<string | null>): State =>
  result.ok ? { kind: 'ready', username: result.value } : { kind: 'failed', code: result.code };

export function UsernameSetting({ userId }: { userId: string }) {
  const { t } = useTranslation('auth');
  const { colors } = useTheme();
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  const load = useCallback(() => loadUsername(supabase, userId).then(toState), [userId]);
  useEffect(() => {
    let current = true;
    void load().then((next) => {
      if (current) setState(next);
    });
    return () => {
      current = false;
    };
  }, [load]);

  async function save() {
    if (busy) return;
    setBusy(true);
    setErrorCode(null);
    const result = await chooseUsername(supabase, userId, draft);
    setBusy(false);
    if (result.ok) setState(toState(result));
    else setErrorCode(result.code);
  }

  const message = (code: string) => {
    if (code === AUTH_ERRORS.usernameTaken.code) return t('errors.usernameTaken');
    if (code === AUTH_ERRORS.usernameInvalid.code) return t('errors.usernameInvalid');
    if (code === AUTH_ERRORS.usernameNetwork.code) return t('errors.network');
    return t('errors.unknown', { code });
  };

  const muted = [styles.text, { color: colors.textMuted }];
  if (state.kind === 'loading') return <Text style={muted}>{t('username')} …</Text>;
  if (state.kind === 'failed') {
    return (
      <View style={styles.group}>
        <Text style={muted}>{message(state.code)}</Text>
        <Button
          variant="text"
          size="small"
          label={t('retry')}
          onPress={() => {
            setState({ kind: 'loading' });
            void load().then(setState);
          }}
        />
      </View>
    );
  }
  if (state.username) return <Text style={muted}>{t('yourUsername', { username: state.username })}</Text>;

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
