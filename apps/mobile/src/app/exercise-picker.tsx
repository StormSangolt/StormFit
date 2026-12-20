import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { attempt } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { safeBack, safePush } from '@/lib/navigation';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { useAuth } from '@/modules/auth';
import { ExercisePickerScreen, getExerciseListItem } from '@/modules/exercises';
import {
  addExercisesToWorkout,
  countSetsLostByReplace,
  getWorkoutView,
  draftExerciseIds,
  pickForEdit,
  replaceExercise,
  ReplaceLosesSetsDialog,
  WORKOUT_ERRORS,
} from '@/modules/workout';

export default function ExercisePickerRoute() {
  const { workoutId, replaceId, editWorkoutId } = useLocalSearchParams<{
    workoutId?: string;
    replaceId?: string;
    editWorkoutId?: string;
  }>();
  const { t } = useTranslation();
  const userId = useAuth().session?.user.id;
  const [pendingReplace, setPendingReplace] = useState<{ lost: number; save: () => void } | null>(null);
  const alreadyInWorkoutIds = useMemo(() => {
    // Editing a saved workout (#23): grey out what the draft has, not what is saved.
    const inDraft = editWorkoutId ? draftExerciseIds(editWorkoutId) : undefined;
    if (inDraft) return new Set(inDraft);
    const target = workoutId ?? editWorkoutId;
    if (!target) return undefined;
    const view = getWorkoutView(repositoryDeps.db, target);
    return view ? new Set(view.exercises.map((e) => e.exerciseId)) : undefined;
  }, [workoutId, editWorkoutId]);

  // «Erstatt» (#28): the exercise being replaced steers the order of the list.
  const replacing = useMemo(() => {
    if (!workoutId || !replaceId) return undefined;
    const current = getWorkoutView(repositoryDeps.db, workoutId)?.exercises.find((e) => e.id === replaceId);
    return current ? (getExerciseListItem(repositoryDeps.db, current.exerciseId) ?? undefined) : undefined;
  }, [workoutId, replaceId]);

  return (
    <>
      <ExercisePickerScreen
        db={repositoryDeps.db}
        userId={userId}
        alreadyInWorkoutIds={alreadyInWorkoutIds}
        replacing={replacing}
        onShowExercise={(exerciseId) => safePush({ pathname: '/exercise/[id]', params: { id: exerciseId } })}
        onConfirm={(exerciseIds) => {
          // Editing a saved workout: the editor adds them to its draft (#23).
          if (editWorkoutId) {
            pickForEdit(editWorkoutId, exerciseIds);
            safeBack();
            return;
          }
          const newId = exerciseIds[0];
          const save = () => {
            if (workoutId && userId) {
              const result = attempt(
                () =>
                  replaceId && newId
                    ? replaceExercise(repositoryDeps, userId, replaceId, newId)
                    : addExercisesToWorkout(repositoryDeps, userId, workoutId, exerciseIds),
                WORKOUT_ERRORS.saveFailed,
                { flow: 'workout', operation: 'saveExercises' },
              );
              if (!result.ok) notify(t('error.withCode', { code: result.code }));
            }
            safeBack();
          };
          // Replacing with an exercise that logs other fields deletes ticked sets: ask first (#28).
          const lost = replaceId && newId ? countSetsLostByReplace(repositoryDeps.db, replaceId, newId) : 0;
          if (lost > 0) setPendingReplace({ lost, save });
          else save();
        }}
        onCancel={() => safeBack()}
      />
      {pendingReplace ? (
        <ReplaceLosesSetsDialog
          count={pendingReplace.lost}
          onConfirm={() => {
            setPendingReplace(null);
            pendingReplace.save();
          }}
          onCancel={() => setPendingReplace(null)}
        />
      ) : null}
    </>
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
