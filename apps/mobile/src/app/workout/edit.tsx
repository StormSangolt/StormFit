import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { db } from '@/db';
import { attempt } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { safePush } from '@/lib/navigation';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { useLeaveGuard } from '@/lib/useLeaveGuard';
import { useAuth } from '@/modules/auth';
import {
  getExerciseInfos,
  getWorkoutView,
  saveWorkoutEdits,
  setDraftExercises,
  takePickedForEdit,
  WORKOUT_ERRORS,
  WorkoutEditScreen,
} from '@/modules/workout';

/** Edits a saved workout (#23). The draft lives in the screen until «Lagre». */
export default function WorkoutEditRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const userId = useAuth().session?.user.id;
  // Read once: the editor works on its own copy.
  const [workout] = useState(() => (id ? getWorkoutView(db, id) : null));
  const focused = useIsFocused();
  const { close, onUnsavedChange, cancelRef } = useLeaveGuard();

  return (
    <WorkoutEditScreen
      workout={workout && workout.endedAt ? workout : null}
      newId={repositoryDeps.newId}
      now={repositoryDeps.now}
      takePicked={() => (id ? getExerciseInfos(db, takePickedForEdit(id)) : [])}
      onAddExercises={(exerciseIds) => {
        if (!id) return;
        setDraftExercises(id, exerciseIds);
        safePush({ pathname: '/exercise-picker', params: { editWorkoutId: id } });
      }}
      onSave={(draft) => {
        if (!userId) return { ok: false, code: WORKOUT_ERRORS.notSaved.code };
        const result = attempt(() => saveWorkoutEdits(repositoryDeps, userId, draft), WORKOUT_ERRORS.saveFailed, {
          flow: 'workout',
          operation: 'save',
        });
        if (!result.ok) notify(t('error.withCode', { code: result.code }));
        return result;
      }}
      onClose={close}
      focused={focused}
      onUnsavedChange={onUnsavedChange}
      cancelRef={cancelRef}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
