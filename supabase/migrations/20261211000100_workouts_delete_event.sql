-- workout-service: publish workout.deleted.v1 when a finished workout is deleted.
-- Active (unfinished) workouts are never published to other services, so discarding one stays silent.

create function workouts.publish_workout_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.ended_at is not null then
    perform events.publish(
      'workout.deleted.v1',
      jsonb_build_object(
        'workoutId', old.id,
        'userId', old.user_id
      )
    );
  end if;
  return old;
end;
$$;

revoke all on function workouts.publish_workout_deleted() from public, anon, authenticated;

create trigger workouts_publish_deleted
  after delete on workouts.workouts
  for each row
  execute function workouts.publish_workout_deleted();
