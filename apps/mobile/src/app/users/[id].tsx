/** Route: another user's profile (#6). */
import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { safeBack } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import { loadUserProfile, UserProfileScreen } from '@/modules/social';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function UserProfileRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => loadUserProfile(supabase, id), [id]);
  return <UserProfileScreen load={load} onBack={() => safeBack()} />;
}
