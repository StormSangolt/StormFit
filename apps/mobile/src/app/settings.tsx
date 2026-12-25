import { useCallback } from 'react';

import { repositoryDeps } from '@/lib/repositoryDeps';
import { ok } from '@/lib/result';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/modules/auth';
import { SettingsScreen } from '@/modules/profile';
import { loadUserProfile, PrivateProfileSetting, setProfilePrivate } from '@/modules/social';
import { workoutRoutineSaver } from '@/wiring/saveWorkoutAsRoutine';

export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

export default function SettingsRoute() {
  const userId = useAuth().session?.user.id;
  return (
    <SettingsScreen
      deps={repositoryDeps}
      forgetWorkouts={workoutRoutineSaver.forget}
      privateProfile={userId ? <OwnPrivacy userId={userId} /> : null}
    />
  );
}

function OwnPrivacy({ userId }: { userId: string }) {
  const load = useCallback(async () => {
    const profile = await loadUserProfile(supabase, userId);
    return profile.ok ? ok(profile.value.isPrivate) : profile;
  }, [userId]);
  return <PrivateProfileSetting load={load} onChange={(isPrivate) => setProfilePrivate(supabase, userId, isPrivate)} />;
}
