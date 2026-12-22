import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { useDbQuery } from '@/db/useDbQuery';
import { closeRoute, safeBack, safePush } from '@/lib/navigation';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { startRoutineAndOpen } from '@/wiring/startRoutine';
import { useAuth } from '@/modules/auth';
import { getRoutine, RoutinePreviewScreen } from '@/modules/routines';

export default function RoutinePreviewRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useAuth().session?.user.id ?? '';
  const routine = useDbQuery(() => getRoutine(repositoryDeps.db, userId, id), [userId, id]);

  // Deleted from the editor: nothing left to show.
  useEffect(() => {
    if (!routine) closeRoute();
  }, [routine]);
  if (!routine) return null;

  return (
    <RoutinePreviewScreen
      routine={routine}
      onStart={() => startRoutineAndOpen(userId, routine.id, () => router.replace('/workout/active'))}
      onEdit={() => safePush({ pathname: '/routine/edit', params: { id: routine.id } })}
      onClose={() => safeBack()}
      onOpenExercise={(exerciseId) => safePush({ pathname: '/exercise/[id]', params: { id: exerciseId } })}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
