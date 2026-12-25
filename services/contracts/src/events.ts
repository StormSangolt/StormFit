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

/** Sent when a workout is finished, and again when it is changed later (#12): the newest one per workout counts. */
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
export type WorkoutDeletedV1 = EventEnvelope<'workout.deleted.v1', WorkoutDeletedV1Payload>;
export type UserFollowedV1 = EventEnvelope<'user.followed.v1', UserFollowedV1Payload>;

export type DomainEvent = WorkoutCompletedV1 | WorkoutDeletedV1 | UserFollowedV1;
export type DomainEventName = DomainEvent['name'];

/** pgmq queues, one per consumer. Must match `events.subscriptions` in the DB. */
export const QUEUES = {
  socialWorkoutEvents: 'social_workout_events',
  hevyWorkoutEvents: 'hevy_workout_events',
} as const;
