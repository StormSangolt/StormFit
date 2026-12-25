/** Route: search for users (#6), with the way to the user's follow requests (#8). */
import { router } from 'expo-router';
import { useCallback, useState } from 'react';

import { safeBack, safePush } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import { useScreenFocus } from '@/lib/useScreenFocus';
import { useAuth } from '@/modules/auth';
import { loadFollowRequests, searchUsers, UserSearchScreen } from '@/modules/social';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function UserSearchRoute() {
  const userId = useAuth().session?.user.id ?? '';
  const search = useCallback((query: string) => searchUsers(supabase, query), []);
  const [requestCount, setRequestCount] = useState(0);
  // Again when coming back from the requests, where some may have been answered.
  useScreenFocus(
    useCallback(() => {
      let current = true;
      void loadFollowRequests(supabase, userId).then((result) => {
        // A failure only means no number here; the requests screen shows the error.
        if (current) setRequestCount(result.ok ? result.value.length : 0);
      });
      return () => {
        current = false;
      };
    }, [userId]),
  );
  return (
    <UserSearchScreen
      search={search}
      requestCount={requestCount}
      ownId={userId}
      onOpenRequests={() => safePush('/users/requests')}
      onOpen={(id) => {
        // The own profile is a tab: go back to it instead of stacking the tabs once more (#267).
        if (id === userId) router.dismissTo('/profile');
        else safePush({ pathname: '/users/[id]', params: { id } });
      }}
      onBack={() => safeBack()}
    />
  );
}
