/** The feed on Hjem (#11): workouts of the people the user follows, with pull to refresh. */
import { type ReactElement, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet } from 'react-native';

import { notify } from '@/lib/ErrorView';
import type { Result } from '@/lib/result';
import { spacing, useTheme } from '@/lib/theme';
import { useScreenFocus } from '@/lib/useScreenFocus';

import type { FeedItem } from './feed';
import { FeedRow } from './FeedRow';
import { LoadFailed } from './LoadFailed';

interface FeedListProps {
  /** Must keep its identity between renders: a new function loads again. */
  load: () => Promise<Result<FeedItem[]>>;
  onOpenUser: (userId: string) => void;
  onOpenWorkout: (workoutId: string) => void;
  /** Shown when nobody the user follows has a workout. */
  empty: ReactElement;
}

export function FeedList({ load, onOpenUser, onOpenWorkout, empty }: FeedListProps) {
  const { t } = useTranslation('social');
  const { colors } = useTheme();
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [failedCode, setFailedCode] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const newest = useRef(0);

  const update = useCallback(async (): Promise<string | null> => {
    const request = ++newest.current;
    const result = await load();
    // An answer to an earlier request must not replace the newest one.
    if (request !== newest.current) return null;
    setRefreshing(false);
    setFailedCode(result.ok ? null : result.code);
    if (result.ok) setItems(result.value);
    return result.ok ? null : result.code;
  }, [load]);

  // Also when coming back to Hjem, for example after following someone. Workouts already shown stay,
  // and a failure is silent then: without network a message on every visit to Hjem would only be noise.
  useScreenFocus(useCallback(() => void update(), [update]));

  const pull = async () => {
    setRefreshing(true);
    const code = await update();
    // Without workouts on the screen the error takes their place instead.
    if (code && items?.length) notify(t('feed.refreshFailed', { code }));
  };
  const retry = () => {
    setFailedCode(null);
    setItems(null);
    void update();
  };

  let placeholder = empty;
  if (failedCode) placeholder = <LoadFailed code={failedCode} onRetry={retry} />;
  else if (!items) placeholder = <ActivityIndicator testID="feed-loading" color={colors.primary} style={styles.spinner} />;

  return (
    <FlatList
      testID="feed"
      style={styles.list}
      contentContainerStyle={styles.content}
      data={items ?? []}
      keyExtractor={(item) => item.workoutId}
      renderItem={({ item, index }) => (
        <FeedRow item={item} first={index === 0} onOpenUser={onOpenUser} onOpenWorkout={onOpenWorkout} />
      )}
      ListEmptyComponent={placeholder}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void pull()}
          tintColor={colors.primary}
          colors={[colors.primary]}
          progressBackgroundColor={colors.surface}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  content: { paddingBottom: spacing.screen },
  spinner: { paddingVertical: spacing.section },
});
