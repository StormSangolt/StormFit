import i18n from '@/i18n';
import { attempt, type AppError, type Result } from '@/lib/result';
import { notify } from '@/lib/ErrorView';
import { openRoute } from '@/lib/navigation';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { appRestTimer } from '@/wiring/appRestTimer';
import { getRoutine, ROUTINE_ERRORS, startRoutine } from '@/modules/routines';
import {
  askStartOverActive,
  endWorkoutAndStopRest,
  getWorkoutView,
  startWorkoutAgain,
  startWorkoutFromPlan,
  WORKOUT_ERRORS,
} from '@/modules/workout';

const showError = (code: string) => notify(i18n.t('error.withCode', { code }));

/**
 * Starts a workout and opens it. With a workout already active, the user
 * chooses: stay (nothing happens), continue that one, or discard it and start
 * the new one. `getWorkoutName` names the new one in that question.
 */
function startAndOpen({
  start,
  fallback,
  open,
  getWorkoutName,
  context,
}: {
  start: (options?: { discardActive?: boolean }) => Result<string>;
  fallback: AppError;
  open: () => void;
  getWorkoutName?: () => string | undefined;
  context: { flow: string; operation: string };
}): void {
  const result = attempt(() => start(), fallback, context);
  if (result.ok) return open();
  if (result.code !== WORKOUT_ERRORS.activeExists.code) return showError(result.code);

  askStartOverActive({
    routineName: getWorkoutName?.(),
    t: i18n.getFixedT(null, 'workout'),
    onResume: open,
    onStartNew: () => {
      // The old workout's rest timer stops only once it is really gone.
      const replaced = attempt(
        () => endWorkoutAndStopRest(() => start({ discardActive: true }), appRestTimer),
        fallback,
        context,
      );
      if (!replaced.ok) return showError(replaced.code);
      open();
    },
  });
}

/**
 * Starts the routine and opens the workout. With a workout already active,
 * the user chooses: stay (nothing happens), continue that one, or discard it
 * and start the routine. `open` shows the workout (from a preview: replace it).
 */
export function startRoutineAndOpen(userId: string, routineId: string, open: () => void = () => openRoute('/workout/active')): void {
  startAndOpen({
    start: (options) => startRoutine(repositoryDeps, userId, routineId, options),
    fallback: ROUTINE_ERRORS.saveFailed,
    open,
    getWorkoutName: () => getRoutine(repositoryDeps.db, userId, routineId)?.name ?? '',
    context: { flow: 'routine', operation: 'start' },
  });
}

/**
 * «Start tom økt»: starts an empty workout and opens it. With a workout
 * already active, the user chooses as for a routine: stay, continue that
 * one, or discard it and start an empty one.
 */
export function startEmptyAndOpen(userId: string, open: () => void = () => openRoute('/workout/active')): void {
  const empty = { routineId: null, exercises: [] };
  startAndOpen({
    start: (options) => startWorkoutFromPlan(repositoryDeps, userId, empty, options),
    fallback: WORKOUT_ERRORS.saveFailed,
    open,
    context: { flow: 'workout', operation: 'start' },
  });
}

/**
 * «Tren denne igjen» (#84): starts a new workout with the saved workout's
 * exercises in the same order and opens it. With a workout already active,
 * the user chooses as for a routine: stay, continue that one, or discard it
 * and start the new one.
 */
export function startWorkoutAgainAndOpen(userId: string, workoutId: string, open: () => void = () => openRoute('/workout/active')): void {
  startAndOpen({
    start: (options) => startWorkoutAgain(repositoryDeps, userId, workoutId, options),
    fallback: WORKOUT_ERRORS.saveFailed,
    open,
    context: { flow: 'workout', operation: 'start' },
    getWorkoutName: () => {
      const saved = getWorkoutView(repositoryDeps.db, workoutId);
      if (!saved) return undefined;
      if (saved.title) return saved.title;
      const date = new Intl.DateTimeFormat(i18n.language, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      });
      return date.format(saved.startedAt);
    },
  });
}
