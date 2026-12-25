/**
 * Exercises module: the local exercise library (Hevy's exercise templates),
 * search and filter.
 */
export { EXERCISES_ERRORS } from './errors';
export { listLibraryEntries, seedExerciseLibrary, toLibraryExercise, type HevyExerciseTemplate, type LibraryEntry } from './library';
export {
  CUSTOM_EXERCISE_NAME_MAX,
  CUSTOM_EXERCISE_NAME_MIN,
  EQUIPMENT_OPTIONS,
  MUSCLE_OPTIONS,
  validateCustomExercise,
  type CustomExerciseErrorCode,
  type CustomExerciseInput,
  type CustomExerciseValidation,
  type CustomExerciseValue,
} from './customExercise';
export { createCustomExercise, type CreateExerciseDeps } from './customExerciseStorage';
export { refreshExerciseLibrary } from './remoteLibrary';
export { exerciseImageUri } from './exerciseImageUri';
export { BUNDLED_EXERCISES } from './bundledExercises';
export { starterReplacements, type StarterReplacement } from './starterReplacements';
export { useExerciseLibrarySeed } from './useExerciseLibrary';
export {
  equipmentTypes,
  muscleGroups,
  searchExercises,
  type Equipment,
  type ExerciseFilter,
  type ExerciseListItem,
  type MuscleGroup,
} from './search';
export {
  buildExercisePickerSections,
  DEFAULT_RECENT_EXERCISES_LIMIT,
  getRecentExerciseUsage,
  hasActiveExerciseFilter,
  rankRecentExercises,
  type ExercisePickerFilter,
  type ExercisePickerSection,
  type ExerciseUsage,
} from './recent';
export { expandSearchTerm, matchMuscleQuery, normalizeSearchToken, searchMatchRank } from './synonyms';
export { ExercisePickerList, ExercisePickerScreen } from './ExercisePickerScreen';
export { ExerciseDetailScreen } from './ExerciseDetailScreen';
export { getExerciseListItem, isSameMovement, sortBySimilarity } from './similar';
export { MuscleMap, type MuscleMapProps } from './MuscleMap';
export { ExerciseArtwork, type ExerciseArtworkProps } from './ExerciseArtwork';
export {
  EMPTY_EXERCISE_ARTWORK,
  exerciseArtworkColumns,
  toExerciseArtwork,
  withExerciseArtwork,
  type ExerciseArtworkData,
} from './artworkData';
export { EquipmentIcon, type EquipmentIconProps } from './EquipmentIcon';
export {
  buildExerciseHighlights,
  buildMuscleHeatmap,
  MAP_MUSCLE_GROUPS,
  preferredBodySide,
  type BodySide,
} from './muscleMapping';
