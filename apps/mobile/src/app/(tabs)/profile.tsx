import { randomUUID } from 'expo-crypto';
import { useCallback } from 'react';

import { PauseWhenHidden } from '@/db/PauseWhenHidden';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { ok } from '@/lib/result';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/modules/auth';
import { loadHevyStatus, useHevyProblems } from '@/modules/hevySync';
import { ProfileScreen } from '@/modules/profile';
import { loadUserProfile, OwnAvatar, pickAvatar, removeAvatar, saveAvatar } from '@/modules/social';

const loadStatus = () => loadHevyStatus();

export default function ProfileTab() {
  const { session, offline } = useAuth();
  const userId = offline ? undefined : session?.user.id;
  const hevyProblems = useHevyProblems(userId, loadStatus);
  return (
    <PauseWhenHidden>
      <ProfileScreen deps={repositoryDeps} hevyProblems={hevyProblems} avatar={userId ? (initials) => <Avatar key={userId} userId={userId} initials={initials} /> : undefined} />
    </PauseWhenHidden>
  );
}

function Avatar({ userId, initials }: { userId: string; initials: string }) {
  const load = useCallback(async () => {
    const profile = await loadUserProfile(supabase, userId);
    return profile.ok ? ok(profile.value.avatarPath ?? null) : profile;
  }, [userId]);
  const pickAndSave = async () => {
    const picked = await pickAvatar();
    return picked.ok && picked.value ? saveAvatar(supabase, userId, picked.value, randomUUID) : (picked as typeof picked & { value: null });
  };
  return <OwnAvatar userId={userId} initials={initials} load={load} pickAndSave={pickAndSave} remove={() => removeAvatar(supabase, userId)} />;
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
