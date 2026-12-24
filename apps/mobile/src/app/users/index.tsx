/** Route: search for users (#6). */
import { useCallback } from 'react';

import { safeBack, safePush } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/modules/auth';
import { searchUsers, UserSearchScreen } from '@/modules/social';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function UserSearchRoute() {
  const userId = useAuth().session?.user.id ?? '';
  const search = useCallback((query: string) => searchUsers(supabase, userId, query), [userId]);
  return (
    <UserSearchScreen
      search={search}
      onOpen={(id) => safePush({ pathname: '/users/[id]', params: { id } })}
      onBack={() => safeBack()}
    />
  );
}
