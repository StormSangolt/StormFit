/** Route: a workout from the feed (#270), by its workout id. */
import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { safeBack, safePush } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import { FeedWorkoutScreen, loadFeedWorkout } from '@/modules/social';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function FeedWorkoutRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => loadFeedWorkout(supabase, id), [id]);
  return (
    <FeedWorkoutScreen
      load={load}
      onOpenUser={(userId) => safePush({ pathname: '/users/[id]', params: { id: userId } })}
      onBack={() => safeBack()}
    />
  );
}
