import { safePush } from '@/lib/navigation';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { useAuth } from '@/modules/auth';
import { HevyImportScreen, pickTextFile } from '@/modules/hevyImport';

export default function HevyImportRoute() {
  const userId = useAuth().session?.user.id;
  const { close, onUnsavedChange, cancelRef } = useLeaveGuard();

  if (!userId) return null;
  return (
    <HevyImportScreen
      deps={repositoryDeps}
      userId={userId}
      pickFile={pickTextFile}
      onClose={close}
      onMakeRoutine={(fromWorkoutId) => safePush({ pathname: '/routine/edit', params: { fromWorkoutId } })}
      onUnsavedChange={onUnsavedChange}
      cancelRef={cancelRef}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
