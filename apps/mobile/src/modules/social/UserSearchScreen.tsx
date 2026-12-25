/** «Finn folk» (#6): search for users by username and open a profile, or the user's follow requests (#8). */
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Result } from '@/lib/result';
import { radius, spacing, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { Button, ClearableTextInput, ListRow, ScreenHeader } from '@/lib/ui';

import { LoadFailed } from './LoadFailed';
import { ProfileAvatar } from './ProfileAvatar';
import { MIN_QUERY_LENGTH, normalizeQuery, profileName, type UserProfile } from './users';

/** Wait for a pause in the typing, so each letter is not a request. */
export const SEARCH_DELAY_MS = 300;

interface UserSearchScreenProps {
  /** Must keep its identity between renders: a new function searches again. */
  search: (query: string) => Promise<Result<UserProfile[]>>;
  /** Follow requests waiting for an answer; 0 shows no number. */
  requestCount: number;
  /** The user searching, who is marked «Deg» (#267). */
  ownId: string;
  onOpenRequests: () => void;
  onOpen: (userId: string) => void;
  onBack: () => void;
}

export function UserSearchScreen({ search, requestCount, ownId, onOpenRequests, onOpen, onBack }: UserSearchScreenProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [answer, setAnswer] = useState<{ key: string; query: string; result: Result<UserProfile[]> } | null>(null);

  const query = normalizeQuery(text);
  const active = query.length >= MIN_QUERY_LENGTH;
  const key = `${attempt}:${query}`;

  useEffect(() => {
    if (!active) return;
    // An answer to an earlier search must not replace the newest one.
    let current = true;
    const timer = setTimeout(() => {
      void search(query).then((result) => {
        if (current) setAnswer({ key, query, result });
      });
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [active, key, query, search]);

  const loading = active && answer?.key !== key;
  // While the next letters are looked up, the names that still match stay, so the list does not blink.
  const users =
    active && answer?.result.ok ? answer.result.value.filter((user) => user.username?.startsWith(query)) : [];

  let empty = null;
  if (!active) {
    empty = (
      <>
        <Text style={[styles.hint, { color: colors.textMuted }]}>{t('search.hint')}</Text>
        <ListRow
          testID="open-follow-requests"
          title={t('requests.title')}
          value={requestCount > 0 ? String(requestCount) : undefined}
          chevron
          onPress={onOpenRequests}
        />
      </>
    );
  }
  else if (loading) empty = <ActivityIndicator testID="user-search-loading" color={colors.primary} style={styles.spinner} />;
  else if (answer && !answer.result.ok) {
    empty = (
      <View style={styles.message}>
        <LoadFailed code={answer.result.code} onRetry={() => setAttempt((n) => n + 1)} />
      </View>
    );
  } else empty = <Text style={[styles.hint, { color: colors.textMuted }]}>{t('search.empty', { query })}</Text>;

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.surface }]} edges={['top']}>
      <ScreenHeader title={t('search.title')} left={<Button label={t('back')} variant="text" size="small" onPress={onBack} />} />
      <View style={styles.searchRow}>
        <ClearableTextInput
          testID="user-search-input"
          style={[styles.search, { backgroundColor: colors.surfaceMuted, color: colors.text }]}
          placeholder={t('search.placeholder')}
          placeholderTextColor={colors.placeholder}
          accessibilityLabel={t('search.placeholder')}
          value={text}
          onChangeText={setText}
          autoCorrect={false}
          autoCapitalize="none"
          autoFocus
          returnKeyType="search"
        />
      </View>
      <FlatList
        style={styles.flex}
        data={users}
        keyExtractor={(user) => user.id}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListEmptyComponent={empty}
        renderItem={({ item }) => {
          const name = profileName(item) ?? '';
          const you = item.id === ownId ? t('search.you') : undefined;
          const handle = item.displayName ? `@${item.username}` : undefined;
          return (
            <ListRow
              testID={`user-${item.id}`}
              title={name}
              subtitle={handle}
              leading={<ProfileAvatar profile={item} size={40} />}
              value={you}
              trailing={
                item.isPrivate ? (
                  <SymbolView name={{ ios: 'lock', android: 'lock', web: 'lock' }} tintColor={colors.textMuted} size={18} />
                ) : null
              }
              accessibilityLabel={[name, you, handle, item.isPrivate ? t('profile.private') : null].filter(Boolean).join(', ')}
              chevron
              onPress={() => onOpen(item.id)}
            />
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  searchRow: { paddingHorizontal: spacing.screen, paddingBottom: spacing.compact },
  search: { ...typography.body, minHeight: TOUCH_TARGET, paddingLeft: 14, borderRadius: radius.md },
  hint: { ...typography.caption, paddingHorizontal: spacing.screen, paddingVertical: 12, lineHeight: 20 },
  spinner: { paddingVertical: spacing.section },
  message: { padding: spacing.screen },
});
