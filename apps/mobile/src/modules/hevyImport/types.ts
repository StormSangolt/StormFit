/** Shapes of a Hevy export as the importer understands it. */
import type { SetKind } from '@/db/schema';

export interface HevySet {
  kind: SetKind;
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
}

export interface HevyExercise {
  /** Exercise name as Hevy writes it, e.g. «Bench Press (Barbell)». */
  title: string;
  notes: string | null;
  sets: HevySet[];
}

export interface HevyWorkout {
  /** At most as long as the server accepts. */
  title: string;
  /** True when the title in the file was longer and has been cut. */
  titleShortened: boolean;
  /** Sets left out because the server would reject a value in them. */
  invalidSets: number;
  /**
   * The start time as written in the file, as wall-clock text (e.g.
   * «2026-12-01T17:30»). Identifies the workout on import, so the same file
   * gives the same workouts in any time zone.
   */
  sourceStart: string;
  startedAt: Date;
  endedAt: Date;
  description: string | null;
  exercises: HevyExercise[];
}

/** Something the import leaves out, shown to the user before and after importing. */
export type SkipNote =
  /** A workout whose start time could not be read. */
  | { kind: 'badDate'; title: string; value: string }
  /** Sets with a negative or too large number, which could never be synced. */
  | { kind: 'invalidSets'; title: string; startedAt: Date; count: number }
  /** A workout title cut to the longest the server accepts. */
  | { kind: 'titleShortened'; title: string; startedAt: Date }
  /** Sets with no weight, reps, time or distance. */
  | { kind: 'emptySets'; count: number }
  /**
   * A workout with exercises not in the library. The whole workout waits, so
   * choosing the file again once the exercises exist imports it complete.
   */
  | { kind: 'deferred'; title: string; startedAt: Date; missing: string[] }
  /** A workout with no sets to import. */
  | { kind: 'emptyWorkout'; title: string; startedAt: Date }
  /** The same start time twice in the file: only the first is imported. */
  | { kind: 'duplicateInFile'; title: string; startedAt: Date };

export interface HevyFile {
  workouts: HevyWorkout[];
  skipped: SkipNote[];
}

/** What an import of a file will do (preview) or did (result). */
export interface ImportPlan {
  /** Workouts that will be added, oldest first, with exercises matched to the library. */
  workouts: PlannedWorkout[];
  /** Workouts in the file that the user already has (imported before). */
  alreadyImported: number;
  setCount: number;
  skipped: SkipNote[];
  /** Exercise names in the file that the library does not have; the user can choose an exercise for each. */
  unmatched: string[];
}

export interface PlannedWorkout {
  /** Follows from the user and the file's start time, so a second import finds it. */
  id: string;
  title: string;
  startedAt: Date;
  endedAt: Date;
  notes: string | null;
  exercises: { exerciseId: string; notes: string | null; sets: HevySet[] }[];
}

/** The user's choice per exercise name in the file (as written there) → exercise id. */
export type ExerciseLinks = ReadonlyMap<string, string>;
