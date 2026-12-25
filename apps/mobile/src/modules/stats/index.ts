/**
 * Stats module: offline workout statistics computed locally from SQLite
 * (muscle set counts, heatmaps, weekly/monthly charts and exercise history).
 */
export { STATS_ERRORS } from './errors';
export { DayCalendar } from './DayCalendar';
export {
  exerciseHeadline,
  filterExerciseRows,
  sortExerciseRows,
  type ExerciseHeadline,
  type ExerciseRow,
  type ExerciseRowFilter,
  type ExerciseRowSortKey,
} from './exerciseRows';
export {
  compareWorkoutWithHistory,
  loadWorkoutComparison,
  type ExerciseAllTimeBest,
  type PreviousExerciseSession,
} from './comparison';
export { firstFinishedWorkoutAt, listWorkoutDates, loadWorkoutsInRange } from './workoutsInRange';
export { BUCKET_METRICS, bucketTotals, type BucketMetric, type BucketTotal } from './bucketTotals';
export type { ExerciseComparison, ExerciseProgressDirection, WorkoutComparison } from '@/modules/workout';
export {
  estimateOneRepMax,
  MAX_1RM_REPS,
  summarizeExerciseHistory,
  type BestSetRecord,
  type ExerciseHistorySummary,
  type ExerciseSessionStats,
  type RepRangeDistribution,
} from './exerciseStats';
export { heatmapLevels, type HeatmapLevel } from './heatmap';
export { BALANCE_REGIONS, muscleBalance, type BalanceRegion, type MuscleBalance } from './muscleBalance';
export { exerciseHistory, type ExerciseHistoryRow, type ExerciseHistorySet } from './exerciseHistory';
export { ExerciseHistoryList } from './ExerciseHistoryList';
export { loadExerciseHistory } from './loadExerciseHistory';
export {
  countMuscleSets,
  loadMuscleCountsForRange,
  normalizeMuscleCounts,
  PRIMARY_SET_WEIGHT,
  rankMuscleCounts,
  SECONDARY_SET_WEIGHT,
  summarizeMuscleTraining,
  type MuscleCounts,
  type MuscleExerciseContribution,
  type MuscleSetEntry,
  type MuscleTrainingSummary,
  type RangeMuscleStats,
  type RankedMuscle,
} from './muscleCounts';
export {
  chooseBucket,
  previousDateRange,
  resolveDateRange,
  STATS_PERIODS,
  type ResolvedDateRange,
  type StatsPeriod,
  type TimeBucket,
} from './periods';
export { PeriodPicker, type PeriodRange } from './PeriodPicker';
export {
  advancePrBaseline,
  detectSetPersonalRecords,
  detectWorkoutPersonalRecords,
  emptyPrBaseline,
  loadExercisePrBaselines,
  RECORD_KIND_ORDER,
  type ExercisePrBaseline,
  type PersonalRecordKind,
  type SetPrCheck,
  type WorkoutPersonalRecord,
} from './records';
export { canHavePersonalRecord, personalRecordSetIds } from './prMarks';
export {
  getExerciseProgress,
  getExerciseRecord,
  listExerciseRecords,
  loadExerciseRecordsSummary,
  type ExerciseListEntry,
  type ExerciseProgressPoint,
  type ExerciseRecord,
  type ExerciseRecordsSummary,
} from './exerciseRecords';
export { ExerciseStatsScreen } from './ExerciseStatsScreen';
export { ExerciseProgressCard } from './ExerciseProgressCard';
export {
  computeYAxisTicks,
  filterByChartPeriod,
  findNearestPointIndex,
  layoutPoints,
  ProgressChart,
  type ChartPeriod,
  type ChartPoint,
} from './ProgressChart';
export {
  MuscleBalanceCard,
  type MuscleBalanceRatios,
  type MuscleBalanceValues,
} from './MuscleBalanceCard';
export { StatsScreen } from './StatsScreen';
export { TrendChart, type TrendChartPoint } from './TrendChart';
export { MuscleHeatmapCard, type MuscleHeatmapLevels } from './MuscleHeatmapCard';
export { ExerciseRecordsCard } from './ExerciseRecordsCard';
export {
  LATEST_RECORDS_LIMIT,
  LATEST_RECORDS_WORKOUTS,
  latestRecordsFromWorkouts,
  loadLatestRecords,
  type LatestRecord,
} from './latestRecords';
export {
  loadExerciseTrends,
  SPARKLINE_WORKOUTS,
  sparklineFor,
  type ExerciseTrendPoint,
  type Sparkline,
  type SparklineMetric,
} from './exerciseTrends';
export { LatestRecordsStrip } from './LatestRecordsStrip';
export { sparklinePoints, SparklineView } from './SparklineView';
