/**
 * Versioned domain events. Once a version is published, never change its
 * shape: add a new version (e.g. `workout.completed.v2`) instead.
 *
 * v1 shapes are drafts until the first producer ships (phase 2/3).
 *
 * Consumers must be idempotent: handling the same `eventId` twice must give
 * the same result.
 */

type Uuid = string;
type IsoDateTime = string;

interface EventEnvelope<TName extends string, TPayload> {
  /** Unique per event. Consumers use it for de-duplication. */
  eventId: Uuid;
  /** Name including version, e.g. `workout.completed.v1`. */
  name: TName;
  occurredAt: IsoDateTime;
  payload: TPayload;
}

/**
 * Sent when a workout is finished, and again when it is changed later (#12): the newest one per workout counts.
 * No longer sent: v2 and v3 say the same and more. Consumers may still find an old one in a queue.
 */
export interface WorkoutCompletedV1Payload {
  workoutId: Uuid;
  userId: Uuid;
  routineId: Uuid | null;
  startedAt: IsoDateTime;
  endedAt: IsoDateTime;
  notes: string | null;
  visibility: 'public' | 'followers' | 'private';
  /** Denormalized so consumers (feed) never need to query workout-service. */
  summary: WorkoutSummary;
}

export interface WorkoutSummary {
  totalSets: number;
  /** Body weight counts on bodyweight exercises, but rounded and randomised (#259): never show it as exact. */
  totalVolumeKg: number;
  exercises: { exerciseId: Uuid; name: string; sets: number }[];
}

/** v1 with the sets (#270). For social-service. */
export interface WorkoutCompletedV2Payload extends WorkoutCompletedV1Payload {
  /** In the order of the workout. Only exercises with a ticked set. */
  exercises: CompletedExercise[];
}

export interface CompletedExercise {
  exerciseId: Uuid;
  name: string;
  /** Decides which of the values in a set are used. Floors and steps are in `reps`. */
  type:
    | 'weight_reps'
    | 'reps_only'
    | 'bodyweight_weighted'
    | 'bodyweight_assisted'
    | 'duration'
    | 'distance_duration'
    | 'short_distance_weight'
    | 'floors_duration'
    | 'steps_duration';
  /** The ticked sets in order, warm-ups included. */
  sets: CompletedSet[];
}

export interface CompletedSet {
  kind: 'normal' | 'warmup' | 'drop' | 'failure';
  /** The logged weight: extra weight or help on bodyweight exercises, never the body weight. */
  weightKg: number | null;
  reps: number | null;
  durationS: number | null;
  distanceM: number | null;
}

/**
 * v2 with what hevy-sync needs to put the workout in the user's own Hevy account (#20, #21). Sent together
 * with v2. It has the user's notes on exercises, so it must never go to a service that shows them to others.
 */
export interface WorkoutCompletedV3Payload extends WorkoutCompletedV2Payload {
  title: string | null;
  exercises: WorkoutCompletedV3Exercise[];
}

export interface WorkoutCompletedV3Exercise extends CompletedExercise {
  notes: string | null;
  /** Hevy's `exercise_template_id`; `starter-…` in the list the app ships with, null for the user's own exercises. */
  hevyTemplateId: string | null;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  /** Null means bodyweight. */
  equipment: string | null;
}

export interface WorkoutDeletedV1Payload {
  workoutId: Uuid;
  userId: Uuid;
}

export interface UserFollowedV1Payload {
  followerId: Uuid;
  followeeId: Uuid;
  status: 'pending' | 'accepted';
}

export type WorkoutCompletedV1 = EventEnvelope<'workout.completed.v1', WorkoutCompletedV1Payload>;
export type WorkoutCompletedV2 = EventEnvelope<'workout.completed.v2', WorkoutCompletedV2Payload>;
export type WorkoutCompletedV3 = EventEnvelope<'workout.completed.v3', WorkoutCompletedV3Payload>;
export type WorkoutDeletedV1 = EventEnvelope<'workout.deleted.v1', WorkoutDeletedV1Payload>;
export type UserFollowedV1 = EventEnvelope<'user.followed.v1', UserFollowedV1Payload>;

export type DomainEvent = WorkoutCompletedV1 | WorkoutCompletedV2 | WorkoutCompletedV3 | WorkoutDeletedV1 | UserFollowedV1;
export type DomainEventName = DomainEvent['name'];

/** pgmq queues, one per consumer. Must match `events.subscriptions` in the DB. */
export const QUEUES = {
  socialWorkoutEvents: 'social_workout_events',
  hevyWorkoutEvents: 'hevy_workout_events',
} as const;
