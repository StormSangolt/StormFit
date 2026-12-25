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
 * Every v1 is followed by a v2 about the same change, so a consumer subscribes to one of them.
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

/** v1 with the sets (#270). Also sent alone, when only something that v1 does not show has changed, such as a warm-up. */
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
export type WorkoutDeletedV1 = EventEnvelope<'workout.deleted.v1', WorkoutDeletedV1Payload>;
export type UserFollowedV1 = EventEnvelope<'user.followed.v1', UserFollowedV1Payload>;

export type DomainEvent = WorkoutCompletedV1 | WorkoutCompletedV2 | WorkoutDeletedV1 | UserFollowedV1;
export type DomainEventName = DomainEvent['name'];

/** pgmq queues, one per consumer. Must match `events.subscriptions` in the DB. */
export const QUEUES = {
  socialWorkoutEvents: 'social_workout_events',
  hevyWorkoutEvents: 'hevy_workout_events',
} as const;
