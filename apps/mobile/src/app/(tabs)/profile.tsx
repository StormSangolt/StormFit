import { PauseWhenHidden } from '@/db/PauseWhenHidden';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { ProfileScreen } from '@/modules/profile';

export default function ProfileTab() {
  return (
    <PauseWhenHidden>
      <ProfileScreen deps={repositoryDeps} />
    </PauseWhenHidden>
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
