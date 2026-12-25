import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { attempt } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { useAuth } from '@/modules/auth';
import {
  deleteRoutine,
  getExerciseDetails,
  getRoutine,
  ROUTINE_ERRORS,
  RoutineEditorScreen,
  routineDraftFromWorkout,
  saveRoutine,
} from '@/modules/routines';
import { getWorkoutView } from '@/modules/workout';

export default function RoutineEditRoute() {
  const { id, fromWorkoutId } = useLocalSearchParams<{ id?: string; fromWorkoutId?: string }>();
  const { t, i18n } = useTranslation();
  const userId = useAuth().session?.user.id ?? '';
  const { db } = repositoryDeps;
  // Read once: the editor keeps its own draft until «Lagre».
  const [routine] = useState(() => (id ? getRoutine(db, userId, id) : null));
  const [initialDraft] = useState(() => {
    if (id || !fromWorkoutId || !userId) return undefined;
    const workout = getWorkoutView(db, fromWorkoutId);
    if (!workout || workout.userId !== userId) return undefined;
    const date = new Intl.DateTimeFormat(i18n.language, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(workout.startedAt);
    return routineDraftFromWorkout(workout, t('suggestedName', { ns: 'routines', date }));
  });
  const { close, onUnsavedChange, cancelRef } = useLeaveGuard();

  return (
    <RoutineEditorScreen
      routine={routine}
      initialDraft={initialDraft}
      db={db}
      userId={userId || undefined}
      exerciseDetails={(ids) => getExerciseDetails(db, ids)}
      onSave={(draft) =>
        attempt(() => saveRoutine(repositoryDeps, userId, draft), ROUTINE_ERRORS.saveFailed, {
          flow: 'routine',
          operation: 'save',
        })
      }
      onDelete={() => {
        if (!routine) return;
        const result = attempt(() => deleteRoutine(repositoryDeps, userId, routine.id), ROUTINE_ERRORS.saveFailed, {
          flow: 'routine',
          operation: 'delete',
        });
        if (!result.ok) return notify(t('error.withCode', { code: result.code }));
        close();
      }}
      onClose={close}
      onUnsavedChange={onUnsavedChange}
      cancelRef={cancelRef}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
