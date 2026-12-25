/** Route: another user's profile (#6). */
import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { safeBack, safePush } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/modules/auth';
import {
  followUser,
  loadProfileStats,
  loadProfileWithFollow,
  loadUserWorkouts,
  unfollowUser,
  UserProfileScreen,
  type WorkoutCursor,
} from '@/modules/social';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function UserProfileRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ownId = useAuth().session?.user.id ?? '';
  const load = useCallback(() => loadProfileWithFollow(supabase, ownId, id), [ownId, id]);
  const loadWorkouts = useCallback((after: WorkoutCursor | null) => loadUserWorkouts(supabase, id, after), [id]);
  const loadStats = useCallback(() => loadProfileStats(supabase, id, new Date()), [id]);
  return (
    <UserProfileScreen
      load={load}
      loadWorkouts={loadWorkouts}
      loadStats={loadStats}
      onOpenWorkout={(workoutId) => safePush({ pathname: '/feed/[id]', params: { id: workoutId } })}
      onFollow={() => followUser(supabase, ownId, id)}
      onUnfollow={() => unfollowUser(supabase, ownId, id)}
      onBack={() => safeBack()}
    />
  );
}
