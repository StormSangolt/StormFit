import { PauseWhenHidden } from '@/db/PauseWhenHidden';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { useAuth } from '@/modules/auth';
import { loadHevyStatus, useHevyProblems } from '@/modules/hevySync';
import { ProfileScreen } from '@/modules/profile';

const loadStatus = () => loadHevyStatus();

export default function ProfileTab() {
  const { session, offline } = useAuth();
  const hevyProblems = useHevyProblems(offline ? undefined : session?.user.id, loadStatus);
  return (
    <PauseWhenHidden>
      <ProfileScreen deps={repositoryDeps} hevyProblems={hevyProblems} />
    </PauseWhenHidden>
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
