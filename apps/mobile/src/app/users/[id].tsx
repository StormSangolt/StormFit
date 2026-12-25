/** Route: another user's profile (#6). */
import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/modules/auth';
import { followUser, loadProfileWithFollow, unfollowUser, UserProfileScreen } from '@/modules/social';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function UserProfileRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ownId = useAuth().session?.user.id ?? '';
  const load = useCallback(() => loadProfileWithFollow(supabase, ownId, id), [ownId, id]);
  return (
    <UserProfileScreen
      load={load}
      onFollow={() => followUser(supabase, ownId, id)}
      onUnfollow={() => unfollowUser(supabase, ownId, id)}
      onBack={() => safeBack()}
    />
  );
}
