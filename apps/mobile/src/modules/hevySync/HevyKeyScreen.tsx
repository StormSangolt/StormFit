/**
 * Hevy key screen (#18): save, replace or remove the key. A saved key is never shown, only that it exists.
 * With a key, it also shows how many workouts are sent and what stopped the rest (#22).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Result } from '@/lib/result';
import { radius, spacing, typography, useTheme } from '@/lib/theme';
import { Button, confirm, ScreenHeader } from '@/lib/ui';

import { HEVY_SYNC_ERRORS } from './errors';
import type { HevyStatus } from './hevyStatus';

export interface HevyKeyApi {
  hasKey: () => Promise<Result<boolean>>;
  saveKey: (key: string) => Promise<Result>;
  removeKey: () => Promise<Result>;
  loadStatus: () => Promise<Result<HevyStatus>>;
  retrySending: () => Promise<Result>;
}

interface Props {
  api: HevyKeyApi;
  onClose: () => void;
}

type Status = 'loading' | 'unknown' | 'none' | 'saved';
type Message = { kind: 'done' | 'failed'; text: string };

export function HevyKeyScreen({ api, onClose }: Props) {
  const { t } = useTranslation('hevySync');
  const { colors } = useTheme();
  const [status, setStatus] = useState<Status>('loading');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState<HevyStatus | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  // State is one render behind a fast double tap.
  const running = useRef(false);

  const errorText = useCallback(
    (code: string) => {
      if (code === HEVY_SYNC_ERRORS.offline.code) return t('offline');
      if (code === HEVY_SYNC_ERRORS.invalidKey.code) return t('invalid');
      return t('failed', { code });
    },
    [t],
  );

  const { hasKey } = api;
  const showLoaded = useCallback(
    (result: Result<boolean>) => {
      if (result.ok) setStatus(result.value ? 'saved' : 'none');
      else {
        setStatus('unknown');
        setMessage({ kind: 'failed', text: errorText(result.code) });
      }
    },
    [errorText],
  );

  useEffect(() => {
    let open = true;
    void hasKey().then((result) => {
      if (open) showLoaded(result);
    });
    return () => {
      open = false;
    };
  }, [hasKey, showLoaded]);

  const { loadStatus } = api;
  useEffect(() => {
    if (status !== 'saved') return;
    let open = true;
    // Without an answer the section is left out: what is said about the key above still holds.
    void loadStatus().then((result) => {
      if (open && result.ok) setSending(result.value);
    });
    return () => {
      open = false;
    };
  }, [loadStatus, status]);

  const sendAgain = () =>
    void run(api.retrySending, () => {
      // Waiting now, so nothing is wrong until the server has tried.
      setSending((now) => now && { ...now, problems: [] });
      setMessage({ kind: 'done', text: t('sending.retried') });
    });

  const retry = () => {
    setStatus('loading');
    setMessage(null);
    void hasKey().then(showLoaded);
  };

  const run = async (action: () => Promise<Result>, onDone: () => void) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      if (result.ok) {
        onDone();
        return;
      }
      // Without an answer the server may still have done it, so the old status is no longer certain.
      if (result.code === HEVY_SYNC_ERRORS.offline.code) setStatus('unknown');
      setMessage({ kind: 'failed', text: errorText(result.code) });
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  const canSave = key.trim().length > 0 && !busy && status !== 'loading';
  const save = () => {
    if (!canSave) return;
    void run(
      () => api.saveKey(key),
      () => {
        setKey('');
        setStatus('saved');
        setMessage({ kind: 'done', text: t('savedNow') });
      },
    );
  };

  const remove = async () => {
    const sure = await confirm({
      title: t('removeTitle'),
      message: t('removeMessage'),
      confirmLabel: t('remove'),
      cancelLabel: t('cancel'),
      destructive: true,
    });
    if (!sure) return;
    await run(api.removeKey, () => {
      setStatus('none');
      setMessage({ kind: 'done', text: t('removedNow') });
    });
  };

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.surface }]} edges={['top', 'bottom']}>
      <ScreenHeader title={t('title')} left={<Button variant="text" size="small" label={t('back')} onPress={onClose} />} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Text style={[typography.body, { color: colors.textMuted }]}>{t('intro')}</Text>
        <Text testID="hevy-key-status" style={[typography.body, styles.status, { color: colors.text }]}>
          {t(`status.${status}`)}
        </Text>
        <TextInput
          testID="hevy-key-input"
          value={key}
          onChangeText={(next) => {
            setKey(next);
            setMessage(null);
          }}
          secureTextEntry
          // Not a password for this app: keep it out of keyboards' memory and password managers.
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          importantForAutofill="no"
          textContentType="none"
          accessibilityLabel={t('inputLabel')}
          placeholder={t(status === 'saved' ? 'placeholderReplace' : 'placeholder')}
          placeholderTextColor={colors.placeholder}
          returnKeyType="done"
          onSubmitEditing={save}
          style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceMuted }]}
        />
        {/* Two lines are always reserved, so the buttons stay where they are. */}
        <View style={styles.messageBox}>
          {message ? (
            <Text
              testID="hevy-key-message"
              accessibilityRole={message.kind === 'failed' ? 'alert' : undefined}
              accessibilityLiveRegion="polite"
              style={[typography.caption, { color: message.kind === 'failed' ? colors.danger : colors.textMuted }]}
            >
              {message.text}
            </Text>
          ) : null}
        </View>
        <Button testID="hevy-key-save" label={t(status === 'saved' ? 'replace' : 'save')} onPress={save} disabled={!canSave} />
        {status === 'saved' && sending ? (
          <View testID="hevy-sending" style={styles.sending}>
            <Text style={[typography.body, { color: colors.text }]}>{t('sending.sent', { count: sending.sent })}</Text>
            {sending.problems.length > 0 ? (
              <>
                <Text style={[typography.body, styles.status, { color: colors.danger }]}>
                  {t('sending.problems', { count: sending.problems.length })}
                </Text>
                {[...new Set(sending.problems.map((p) => p.error))].map((error) => (
                  <Text key={error} style={[typography.caption, { color: colors.textMuted }]}>
                    {t(`sending.${error}`)}
                  </Text>
                ))}
                <Button testID="hevy-send-again" variant="text" label={t('sending.retry')} onPress={sendAgain} disabled={busy} />
              </>
            ) : null}
          </View>
        ) : null}
        {status === 'saved' ? (
          <Button testID="hevy-key-remove" variant="text" label={t('remove')} onPress={() => void remove()} disabled={busy} />
        ) : null}
        {status === 'unknown' ? (
          <Button testID="hevy-key-retry" variant="text" label={t('retry')} onPress={retry} disabled={busy} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: spacing.screen, gap: 12 },
  status: { fontWeight: '600' },
  input: { minHeight: 52, paddingHorizontal: 14, borderRadius: radius.md, fontSize: 16 },
  sending: { gap: 8 },
  messageBox: { minHeight: 40 },
});
