/** «Fullfør» in the active workout: the unfinished-sets sheet, then the summary sheet, then saving. */
import { type RefObject, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Visibility } from '@/db/schema';
import type { Result } from '@/lib/result';

import { confirmFinishWorkout, finishWithReceipt } from './confirmFinish';
import { FinishSummarySheet } from './FinishSummarySheet';
import { IncompleteSetsSheet } from './IncompleteSetsSheet';
import { leaveOutExercise, leaveOutSet, type LeftOut, NOTHING_LEFT_OUT, withoutLeftOut } from './leftOut';
import type { FinishDetails, SetValues, WorkoutComparison, WorkoutView } from './storage';
import { summarizeWorkout } from './summary';

interface FlowOptions {
  workout: WorkoutView;
  /** The workout including edits committed since the last render. */
  workoutRef: RefObject<WorkoutView>;
  onDiscard: () => void;
}

export function useFinishFlow({ workout, workoutRef, onDiscard }: FlowOptions) {
  const { t } = useTranslation('workout');
  const [showIncomplete, setShowIncomplete] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  // Removed in the incomplete-sets sheet; the workout changes only when it is saved.
  const [leftOut, setLeftOut] = useState<LeftOut>(NOTHING_LEFT_OUT);
  const finishView = useMemo(() => withoutLeftOut(workout, leftOut), [workout, leftOut]);
  const backToWorkout = () => setLeftOut(NOTHING_LEFT_OUT);
  const finishDetails = (details: FinishDetails): FinishDetails =>
    leftOut.exercises.size > 0 ? { ...details, removedExerciseIds: [...leftOut.exercises] } : details;

  const ask = (stats: ReturnType<typeof summarizeWorkout>) =>
    confirmFinishWorkout(t, stats, {
      onReady: () => setShowSummary(true),
      onDiscard,
      onIncomplete: () => setShowIncomplete(true),
    });

  /** Call after pending drafts are committed. */
  const start = () => {
    // Every «Fullfør» on the workout starts with nothing left out, whatever happened after an earlier sheet.
    setLeftOut(NOTHING_LEFT_OUT);
    // Compute summary from workoutRef after flush so just-committed edits (e.g. cleared reps) take effect immediately.
    ask(summarizeWorkout(workoutRef.current, new Date()));
  };

  const removeSet = (setId: string) => setLeftOut((current) => leaveOutSet(current, setId));
  const removeExercise = (workoutExerciseId: string) =>
    setLeftOut((current) => leaveOutExercise(current, workoutExerciseId));
  const closeIncomplete = () => {
    setShowIncomplete(false);
    backToWorkout();
  };
  const finishIncomplete = () => {
    setShowIncomplete(false);
    const stats = summarizeWorkout(withoutLeftOut(workoutRef.current, leftOut), new Date());
    if (stats.completedSets === 0) {
      // Everything finished was removed: same question as finishing without done sets.
      // «Avbryt» there goes back to the workout with everything in it.
      backToWorkout();
      ask(stats);
      return;
    }
    setShowSummary(true);
  };
  const closeSummary = () => {
    setShowSummary(false);
    backToWorkout();
  };
  const save = (details: FinishDetails, onSave: (details: FinishDetails) => Result<unknown>) => {
    setShowSummary(false);
    finishWithReceipt(t, () => onSave(finishDetails(details)));
  };

  return {
    showIncomplete,
    showSummary,
    finishView,
    start,
    removeSet,
    removeExercise,
    closeIncomplete,
    finishIncomplete,
    closeSummary,
    save,
  };
}

interface SheetsProps {
  flow: ReturnType<typeof useFinishFlow>;
  previousSets: Map<string, SetValues[]>;
  onChangeSet: (setId: string, values: Partial<SetValues>, completed?: boolean) => Result;
  onFinish: (details?: FinishDetails) => Result<unknown>;
  onChangeVisibility?: (visibility: Visibility) => void;
  onSaveAsRoutine?: (workout: WorkoutView, name: string) => Result<unknown>;
  savedRoutineName?: string | null;
  routineNameTakenCode?: string;
  onFinishAndUpdateRoutine?: (details?: FinishDetails) => Result<unknown>;
  compareWorkout?: (workout: WorkoutView) => WorkoutComparison | null;
}

export function FinishSheets({
  flow,
  previousSets,
  onChangeSet,
  onFinish,
  onChangeVisibility,
  onSaveAsRoutine,
  savedRoutineName,
  routineNameTakenCode,
  onFinishAndUpdateRoutine,
  compareWorkout,
}: SheetsProps) {
  return (
    <>
      {flow.showIncomplete && (
        <IncompleteSetsSheet
          workout={flow.finishView}
          previousSets={previousSets}
          onChangeSet={onChangeSet}
          onDeleteSet={flow.removeSet}
          onRemoveExercise={flow.removeExercise}
          onClose={flow.closeIncomplete}
          onFinish={flow.finishIncomplete}
        />
      )}
      {flow.showSummary && (
        <FinishSummarySheet
          workout={flow.finishView}
          compare={compareWorkout}
          onBack={flow.closeSummary}
          onSave={(details) => flow.save(details, onFinish)}
          onChangeVisibility={onChangeVisibility}
          onSaveAsRoutine={onSaveAsRoutine}
          savedRoutineName={savedRoutineName}
          routineNameTakenCode={routineNameTakenCode}
          onSaveAndUpdateRoutine={
            onFinishAndUpdateRoutine ? (details) => flow.save(details, onFinishAndUpdateRoutine) : undefined
          }
        />
      )}
    </>
  );
}
