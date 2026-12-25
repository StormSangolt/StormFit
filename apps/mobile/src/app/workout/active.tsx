import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { db } from '@/db';
import type { SetKind, Visibility } from '@/db/schema';
import { useDbQuery } from '@/db/useDbQuery';
import { useAuth } from '@/modules/auth';
import { finishWorkoutAndUpdateRoutine, getRoutine, ROUTINE_ERRORS, workoutChangesRoutine } from '@/modules/routines';
import { loadWorkoutComparison, personalRecordSetIds, STATS_ERRORS } from '@/modules/stats';
import { attempt, ok, type Result } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { closeRoute, safeBack, safePush } from '@/lib/navigation';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { appRestTimer } from '@/wiring/appRestTimer';
import { loadLivePrBaselines, prNoticeForSetChange } from '@/wiring/livePersonalRecords';
import { workoutRoutineSaver } from '@/wiring/saveWorkoutAsRoutine';
import {
  ActiveWorkoutScreen,
  addSet,
  deleteSet,
  discardWorkout,
  endWorkoutAndStopRest,
  finishWorkout,
  getActiveWorkoutId,
  getPreviousSets,
  getWeightSuggestions,
  getWorkoutView,
  moveExercise,
  removeExercise,
  removeExerciseAndStopRest,
  restoreSet,
  getRestSettings,
  restSecondsFor,
  setExerciseRest,
  setWorkoutVisibility,
  updateExerciseNotes,
  updateSet,
  updateSetKind,
  WORKOUT_ERRORS,
  type DeletedSet,
  type FinishDetails,
  type PrNoticeData,
  type SetValues,
  type WorkoutView,
} from '@/modules/workout';

const WORKOUT_TABLES = ['workouts', 'workout_exercises', 'sets', 'exercises', 'body_measurements'] as const;
const ROUTINE_TABLES = ['routines', 'routine_exercises'] as const;
const REST_TABLES = ['exercise_rest'] as const;
// Previous sets only come from finished workouts, never from set edits in the active workout.
const PREVIOUS_SETS_TABLES = ['workouts'] as const;
// Records also count body weight (#59).
const BASELINE_TABLES = ['workouts', 'body_measurements'] as const;

export default function ActiveWorkoutRoute() {
  const { t } = useTranslation();
  const userId = useAuth().session?.user.id ?? '';
  const workout = useDbQuery(
    () => {
      const id = getActiveWorkoutId(db, userId);
      return id ? getWorkoutView(db, id) : null;
    },
    [userId],
    WORKOUT_TABLES,
  );
  const restByExercise = useDbQuery(() => getRestSettings(db, userId), [userId], REST_TABLES);
  // Re-read when routines change: after a save the reopened summary shows «Lagret», after deleting it the button again.
  const workoutId = workout?.id ?? null;
  const savedRoutineName = useDbQuery(
    () => (workoutId ? workoutRoutineSaver.savedName(repositoryDeps, userId, workoutId) : null),
    [userId, workoutId],
    ROUTINE_TABLES,
  );
  const routineChanged = useDbQuery(
    () => {
      if (!workout?.routineId) return false;
      const routine = getRoutine(db, userId, workout.routineId);
      return routine ? workoutChangesRoutine(routine, workout) : false;
    },
    [userId, workout],
    ROUTINE_TABLES,
  );

  const exerciseIds = workout?.exercises.map((e) => e.exerciseId) ?? [];
  const exerciseKey = exerciseIds.join();
  const previousSets = useDbQuery(
    () => getPreviousSets(db, userId, exerciseIds),
    [userId, exerciseKey],
    PREVIOUS_SETS_TABLES,
  );
  const weightSuggestions = useDbQuery(
    () => (workoutId ? getWeightSuggestions(db, userId, workoutId) : undefined),
    [userId, workoutId, exerciseKey],
    PREVIOUS_SETS_TABLES,
  );
  // Each exercise's records from finished workouts (#30); the active workout is compared against them.
  const prBaselines = useDbQuery(
    () => loadLivePrBaselines(db, userId, workoutId, exerciseIds),
    [userId, workoutId, exerciseKey],
    BASELINE_TABLES,
  );
  // A string key keeps the Set's identity while the PR sets stay the same, so exercise cards do not re-render on every edit.
  const prKey = useMemo(
    () => (workout ? [...personalRecordSetIds(workout, prBaselines)].sort().join(',') : null),
    [workout, prBaselines],
  );
  const prSetIds = useMemo(() => (prKey === null ? undefined : new Set(prKey ? prKey.split(',') : [])), [prKey]);
  const [prNotice, setPrNotice] = useState<PrNoticeData | null>(null);
  const dismissPrNotice = useCallback(() => setPrNotice(null), []);

  const workoutRef = useRef(workout);
  const restRef = useRef(restByExercise);
  const prBaselinesRef = useRef(prBaselines);
  useEffect(() => {
    workoutRef.current = workout;
    restRef.current = restByExercise;
    prBaselinesRef.current = prBaselines;
  });

  useEffect(() => {
    if (!workout) closeRoute();
  }, [workout]);

  // Run a write the user asked for; on failure, say so with the code instead of crashing.
  const run = useCallback(
    <T,>(write: () => Result<T>): Result<T> => {
      const result = attempt(write, WORKOUT_ERRORS.saveFailed, { flow: 'workout', operation: 'save' });
      if (!result.ok) notify(t('error.withCode', { code: result.code }));
      return result;
    },
    [t],
  );

  const onSetRest = useCallback(
    (exerciseId: string, restSec: number | null) => {
      const result = attempt(
        () => setExerciseRest(repositoryDeps, userId, exerciseId, restSec),
        WORKOUT_ERRORS.saveFailed,
        { flow: 'workout', operation: 'setRest' },
      );
      if (!result.ok) notify(t('error.withCode', { code: result.code }));
      return result;
    },
    [t, userId],
  );

  const onAddExercises = useCallback(() => {
    const id = workoutRef.current?.id;
    if (id) safePush({ pathname: '/exercise-picker', params: { workoutId: id } });
  }, []);

  const onReplaceExercise = useCallback((workoutExerciseId: string) => {
    const id = workoutRef.current?.id;
    if (id) safePush({ pathname: '/exercise-picker', params: { workoutId: id, replaceId: workoutExerciseId } });
  }, []);

  // The exercise page opens as a modal over the workout, so «Tilbake» returns to it unchanged (#33).
  const onOpenExercise = useCallback(
    (exerciseId: string) => safePush({ pathname: '/exercise/[id]', params: { id: exerciseId } }),
    [],
  );

  const onMinimize = useCallback(() => safeBack(), []);

  const onSaveAsRoutine = useCallback(
    (current: WorkoutView, name: string) => workoutRoutineSaver.save(repositoryDeps, userId, current, name),
    [userId],
  );

  const onChangeSet = useCallback((setId: string, values: Partial<SetValues>, completed?: boolean) => {
    const result = attempt(() => updateSet(repositoryDeps, setId, values, completed), WORKOUT_ERRORS.saveFailed, {
      flow: 'workout',
      operation: 'updateSet',
    });
    if (!result.ok) return result;
    // Unticking the set that started the rest stops it; an older set leaves the running rest alone.
    if (completed === false) {
      appRestTimer.stopIfFrom(setId);
      return result;
    }
    // A working set that becomes a record gets a short live notice (#30): when ticked, or when a
    // ticked set is corrected to more reps or weight (#137), so the notice follows the PR mark.
    const current = workoutRef.current;
    const notice = current
      ? prNoticeForSetChange(current, prBaselinesRef.current, setId, values, completed, new Date())
      : null;
    if (notice) setPrNotice(notice);
    if (completed !== true) return result;
    // Ticking a set starts the rest, if the user turned it on for this exercise.
    const exercise = current?.exercises.find((e) => e.sets.some((s) => s.id === setId));
    const rest = exercise ? restSecondsFor(restRef.current[exercise.exerciseId]) : null;
    if (rest !== null) appRestTimer.start(rest, setId);
    return result;
  }, []);

  const onAddSet = useCallback(
    (workoutExerciseId: string) => void run(() => ok(addSet(repositoryDeps, workoutExerciseId))),
    [run],
  );

  const onDeleteSet = useCallback(
    (setId: string) => {
      const result = attempt(() => deleteSet(repositoryDeps, setId), WORKOUT_ERRORS.saveFailed, {
        flow: 'workout',
        operation: 'deleteSet',
      });
      if (!result.ok) {
        notify(t('error.withCode', { code: result.code }));
        return null;
      }
      appRestTimer.stopIfFrom(setId);
      return result.value;
    },
    [t],
  );

  const onRestoreSet = useCallback((deleted: DeletedSet) => void run(() => restoreSet(repositoryDeps, deleted)), [run]);

  const onChangeSetKind = useCallback(
    (setId: string, kind: SetKind) => run(() => updateSetKind(repositoryDeps, setId, kind)),
    [run],
  );

  const onChangeExerciseNotes = useCallback(
    (workoutExerciseId: string, notes: string) =>
      run(() => updateExerciseNotes(repositoryDeps, userId, workoutExerciseId, notes)),
    [run, userId],
  );

  const onChangeVisibility = useCallback(
    (visibility: Visibility) => {
      const id = workoutRef.current?.id;
      if (id) void run(() => setWorkoutVisibility(repositoryDeps, userId, id, visibility));
    },
    [run, userId],
  );

  // The rest timer stops only once the workout really ended; a failed save keeps it running.
  const onFinish = useCallback(
    (details?: FinishDetails) => {
      const id = workoutRef.current?.id;
      if (!id) return ok();
      return run(() => endWorkoutAndStopRest(() => finishWorkout(repositoryDeps, userId, id, details), appRestTimer));
    },
    [run, userId],
  );

  // Finishes the workout and, in the same transaction, updates the routine it was started from (#110).
  const onFinishAndUpdateRoutine = useCallback(
    (details?: FinishDetails) => {
      const id = workoutRef.current?.id;
      if (!id) return ok();
      return run(() =>
        endWorkoutAndStopRest(
          () => finishWorkoutAndUpdateRoutine(repositoryDeps, userId, id, details),
          appRestTimer,
        ),
      );
    },
    [run, userId],
  );

  // The summary is still worth showing if the history cannot be read.
  const compareWorkout = useCallback(
    (current: WorkoutView) => {
      const result = attempt(() => ok(loadWorkoutComparison(db, userId, current)), STATS_ERRORS.readFailed, {
        flow: 'stats',
        operation: 'compare',
      });
      return result.ok ? result.value : null;
    },
    [userId],
  );

  const onDiscard = useCallback(() => {
    const id = workoutRef.current?.id;
    if (id) void run(() => endWorkoutAndStopRest(() => discardWorkout(repositoryDeps, userId, id), appRestTimer));
  }, [run, userId]);

  const onMoveExercise = useCallback(
    (id: string, toIndex: number) => run(() => moveExercise(repositoryDeps, userId, id, toIndex)),
    [run, userId],
  );

  const onRemoveExercise = useCallback(
    (workoutExerciseId: string) => {
      void run(() => removeExerciseAndStopRest(() => removeExercise(repositoryDeps, userId, workoutExerciseId), appRestTimer));
    },
    [run, userId],
  );

  if (!workout) return null;

  return (
    <ActiveWorkoutScreen
      workout={workout}
      previousSets={previousSets}
      weightSuggestions={weightSuggestions}
      restTimer={appRestTimer}
      restByExercise={restByExercise}
      onSetRest={onSetRest}
      onAddExercises={onAddExercises}
      onReplaceExercise={onReplaceExercise}
      onRemoveExercise={onRemoveExercise}
      onOpenExercise={onOpenExercise}
      onMinimize={onMinimize}
      onChangeSet={onChangeSet}
      onChangeSetKind={onChangeSetKind}
      onChangeExerciseNotes={onChangeExerciseNotes}
      onAddSet={onAddSet}
      onDeleteSet={onDeleteSet}
      onRestoreSet={onRestoreSet}
      onFinish={onFinish}
      onChangeVisibility={onChangeVisibility}
      onSaveAsRoutine={onSaveAsRoutine}
      savedRoutineName={savedRoutineName}
      routineNameTakenCode={ROUTINE_ERRORS.nameTaken.code}
      onFinishAndUpdateRoutine={routineChanged ? onFinishAndUpdateRoutine : undefined}
      compareWorkout={compareWorkout}
      onDiscard={onDiscard}
      onMoveExercise={onMoveExercise}
      prSetIds={prSetIds}
      prNotice={prNotice}
      onDismissPrNotice={dismissPrNotice}
    />
  );
}

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
