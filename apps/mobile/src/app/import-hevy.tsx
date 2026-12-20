import { safeBack } from '@/lib/navigation';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { useAuth } from '@/modules/auth';
import { HevyImportScreen, pickTextFile } from '@/modules/hevyImport';

export default function HevyImportRoute() {
  const userId = useAuth().session?.user.id;
  if (!userId) return null;
  return <HevyImportScreen deps={repositoryDeps} userId={userId} pickFile={pickTextFile} onClose={() => safeBack()} />;
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
