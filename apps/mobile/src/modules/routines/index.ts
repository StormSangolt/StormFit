/**
 * Routines module: the user's workout templates (name, exercises in order,
 * sets per exercise). Rest time is not part of a routine; it is per user and
 * exercise in the workout module. Local SQLite first, every write is queued in the outbox.
 */
export {
  addToDraft,
  DEFAULT_SETS,
  isRoutineNameTaken,
  MAX_SETS,
  MIN_SETS,
  routineDraftFromWorkout,
  routineExercisesFromWorkout,
  stepSets,
  validateRoutineDraft,
  workoutChangesRoutine,
  type RoutineDraft,
  type RoutineDraftExercise,
  type RoutineDraftWorkout,
} from './draft';
export { ROUTINE_ERRORS } from './errors';
export {
  availableTemplates,
  isTemplateDayAdded,
  ROUTINE_TEMPLATES,
  templateExerciseName,
  templateToRoutineDraft,
  type RoutineTemplateDay,
  type RoutineTemplateExercise,
  type RoutineTemplateProgram,
  type TemplateDayId,
  type TemplateProgramId,
} from './templates';
export {
  addMissingRoutines,
  deleteRoutine,
  deleteRoutines,
  finishWorkoutAndUpdateRoutine,
  getExerciseDetails,
  type ExerciseDetails,
  getRoutine,
  listRoutines,
  saveRoutine,
  type RepositoryDeps,
  type RoutineExerciseView,
  type RoutineView,
} from './routineStorage';
export { RoutineEditorScreen } from './RoutineEditorScreen';
export { RoutineList } from './RoutineList';
export { RoutinePreviewScreen } from './RoutinePreviewScreen';
export { startRoutine } from './start';
