import { useCallback } from 'react';

import { repositoryDeps } from '@/lib/repositoryDeps';
import { fail, ok } from '@/lib/result';
import { supabase } from '@/lib/supabase';
import { AUTH_ERRORS, useAuth } from '@/modules/auth';
import { SettingsScreen } from '@/modules/profile';
import { forgetOwnAvatar, loadUserProfile, PrivateProfileSetting, removeAvatar, setProfilePrivate, SOCIAL_ERRORS } from '@/modules/social';
import { workoutRoutineSaver } from '@/wiring/saveWorkoutAsRoutine';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function SettingsRoute() {
  const userId = useAuth().session?.user.id;
  return (
    <SettingsScreen
      deps={repositoryDeps}
      forgetWorkouts={workoutRoutineSaver.forget}
      picture={userId ? { remove: () => removePicture(userId), forget: () => forgetOwnAvatar(userId) } : undefined}
      privateProfile={userId ? <OwnPrivacy userId={userId} /> : null}
    />
  );
}

/** Part of deleting the account, so no network gets the same message there. */
async function removePicture(userId: string) {
  const removed = await removeAvatar(supabase, userId);
  return !removed.ok && removed.code === SOCIAL_ERRORS.network.code ? fail(AUTH_ERRORS.deleteAccountOffline) : removed;
}

function OwnPrivacy({ userId }: { userId: string }) {
  const load = useCallback(async () => {
    const profile = await loadUserProfile(supabase, userId);
    return profile.ok ? ok(profile.value.isPrivate) : profile;
  }, [userId]);
  return <PrivateProfileSetting load={load} onChange={(isPrivate) => setProfilePrivate(supabase, userId, isPrivate)} />;
}
