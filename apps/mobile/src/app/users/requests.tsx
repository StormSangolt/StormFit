/** Route: requests to follow the user (#8). */
import { useCallback } from 'react';

import { safeBack, safePush } from '@/lib/navigation';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/modules/auth';
import { acceptFollowRequest, declineFollowRequest, FollowRequestsScreen, loadFollowRequests } from '@/modules/social';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function FollowRequestsRoute() {
  const ownId = useAuth().session?.user.id ?? '';
  const load = useCallback(() => loadFollowRequests(supabase, ownId), [ownId]);
  return (
    <FollowRequestsScreen
      load={load}
      onAccept={(followerId) => acceptFollowRequest(supabase, ownId, followerId)}
      onDecline={(followerId) => declineFollowRequest(supabase, ownId, followerId)}
      onOpen={(id) => safePush({ pathname: '/users/[id]', params: { id } })}
      onBack={() => safeBack()}
    />
  );
}
