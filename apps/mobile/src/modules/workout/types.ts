/** Shapes the workout module reads and writes. */
import type { AppDb } from '@/db';
import { type ExerciseType, type SetKind, type Visibility } from '@/db/schema';
import type { ExerciseArtworkData } from '@/modules/exercises';

export type { ExerciseArtworkData };

export interface WorkoutSet {
  id: string;
  position: number;
  setKind: SetKind;
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
  completedAt: Date | null;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  position: number;
  notes: string | null;
  sets: WorkoutSet[];
}

export interface Workout {
  id: string;
  userId: string;
  routineId: string | null;
  title?: string | null;
  startedAt: Date;
  endedAt: Date | null;
  notes: string | null;
  visibility: Visibility;
  exercises: WorkoutExercise[];
}

/** What is chosen on the finish summary screen: title and session note (#24), and who can see the workout (#12). */
export interface FinishDetails {
  title?: string | null;
  notes?: string | null;
  visibility?: Visibility;
  /** Exercises removed in the incomplete-sets sheet: deleted with all their sets when the workout is saved. */
  removedExerciseIds?: readonly string[];
}

/** A workout exercise with what the UI needs to show it. */
export interface WorkoutExerciseView extends WorkoutExercise {
  name: string;
  type: ExerciseType;
  artwork: ExerciseArtworkData;
  /** The exercise's standard rest time, in seconds. */
  defaultRestSec: number;
}

export interface WorkoutView extends Omit<Workout, 'exercises'> {
  exercises: WorkoutExerciseView[];
  /** The user's body weight for the day of the workout (`bodyWeightSql`, #59); null or missing when none is logged. */
  bodyWeightKg?: number | null;
}

export type ExerciseProgressDirection = 'up' | 'same' | 'down' | 'new';

export interface ExerciseComparison {
  exerciseId: string;
  exerciseName: string;
  currentVolumeKg: number;
  previousVolumeKg: number | null;
  volumeDeltaKg: number | null;
  currentTopWeightKg: number | null;
  previousTopWeightKg: number | null;
  currentBestE1rmKg: number | null;
  previousBestE1rmKg: number | null;
  direction: ExerciseProgressDirection;
  isTopWeightPr: boolean;
  isE1rmPr: boolean;
  isSessionVolumePr: boolean;
}

export interface WorkoutComparison {
  currentVolumeKg: number;
  /** Sum of previous-session volumes for exercises in this workout that have prior history. */
  previousComparableVolumeKg: number | null;
  volumeDeltaKg: number | null;
  volumeDeltaPct: number | null;
  exercises: ExerciseComparison[];
  /** Exercises that improved over last time or set a new all-time PR. */
  progressedExercises: ExerciseComparison[];
  /** Total count of new all-time PR flags across the workout. */
  prCount: number;
}

export type { RepositoryDeps } from '@/lib/deps';

/** An open transaction, so another module can join its writes to ours. */
export type Tx = Parameters<Parameters<AppDb['transaction']>[0]>[0];

/** What a new workout starts with: exercises in order, each with a number of empty sets. */
export interface WorkoutPlan {
  routineId: string | null;
  exercises: readonly { exerciseId: string; sets: number }[];
}

export type SetValues = Pick<WorkoutSet, 'weightKg' | 'reps' | 'durationS' | 'distanceM'>;

/** A deleted set as it was, so «Angre» can put it back. */
export interface DeletedSet {
  workoutExerciseId: string;
  set: WorkoutSet;
}
