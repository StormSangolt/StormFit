/** Settings → Account (#255): the user's username, or a field to choose one for accounts made before sign-up asked. */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import type { Result } from '@/lib/result';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { Button } from '@/lib/ui';
import { loadUsername } from '@/modules/auth';

import { UsernameForm, useUsernameMessage } from './UsernameForm';

type State = { kind: 'loading' } | { kind: 'failed'; code: string } | { kind: 'ready'; username: string | null };

const toState = (result: Result<string | null>): State =>
  result.ok ? { kind: 'ready', username: result.value } : { kind: 'failed', code: result.code };

export function UsernameSetting({ userId }: { userId: string }) {
  const { t } = useTranslation('auth');
  const { colors } = useTheme();
  const [state, setState] = useState<State>({ kind: 'loading' });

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

  const message = useUsernameMessage();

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

  return <UsernameForm userId={userId} onSaved={(username) => setState({ kind: 'ready', username })} />;
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  text: { fontSize: 12, lineHeight: 17 },
});
