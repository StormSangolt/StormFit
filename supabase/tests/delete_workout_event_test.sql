begin;
select plan(9);

-- #175: seed a pre-existing unconsumed workout.deleted.v1 message so these
-- assertions stay safe against non-empty prod queues.
do $$
begin
  perform pgmq.send(
    'social_workout_events',
    '{"eventId": "00000000-0000-4000-8000-0000000000e0", "name": "workout.deleted.v1", "occurredAt": "2026-12-10T16:00:00Z", "payload": {"workoutId": "00000000-0000-4000-8000-0000000000ef", "userId": "00000000-0000-0000-0000-0000000000e1"}}'::jsonb
  );
end
$$;

-- #41: deleting a synced (finished) workout removes it and its children and publishes workout.deleted.v1.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000e2', 'other@example.com');

insert into workouts.workouts (id, user_id, started_at, ended_at, visibility) values
  ('00000000-0000-4000-8000-0000000000e3', '00000000-0000-0000-0000-0000000000e1', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'followers'),
  ('00000000-0000-4000-8000-0000000000e4', '00000000-0000-0000-0000-0000000000e1', '2026-12-10T19:00:00Z', null, 'followers');

insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('00000000-0000-4000-8000-0000000000e5', '00000000-0000-4000-8000-0000000000e3', '10000000-0000-4000-8000-000000000001', 0);

insert into workouts.sets (id, workout_exercise_id, position, weight_kg, reps) values
  ('00000000-0000-4000-8000-0000000000e6', '00000000-0000-4000-8000-0000000000e5', 0, 100, 5);

-- 1. Another user cannot delete the owner's workout and triggers no event.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000e2", "role": "authenticated"}';
delete from workouts.workouts where id = '00000000-0000-4000-8000-0000000000e3';
reset role;

select is(
  (select count(*)::int from workouts.workouts where id = '00000000-0000-4000-8000-0000000000e3'),
  1,
  'another user cannot delete the owner''s workout'
);
select is(
  (select count(*)::int from pgmq.q_social_workout_events
    where message->>'name' = 'workout.deleted.v1'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-0000000000e3'),
  0,
  'denied delete publishes no event'
);

-- 2. Owner deletes an unfinished (active) workout -> deleted, but no workout.deleted.v1 event.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000e1", "role": "authenticated"}';
delete from workouts.workouts where id = '00000000-0000-4000-8000-0000000000e4';
reset role;

select is(
  (select count(*)::int from workouts.workouts where id = '00000000-0000-4000-8000-0000000000e4'),
  0,
  'owner can delete an active workout'
);
select is(
  (select count(*)::int from pgmq.q_social_workout_events
    where message->>'name' = 'workout.deleted.v1'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-0000000000e4'),
  0,
  'deleting an unfinished workout publishes no workout.deleted.v1 event'
);

-- 3. Owner deletes a finished workout -> workout + children removed, workout.deleted.v1 queued to social only.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000e1", "role": "authenticated"}';
delete from workouts.workouts where id = '00000000-0000-4000-8000-0000000000e3';
reset role;

select is(
  (select count(*)::int from workouts.workouts where id = '00000000-0000-4000-8000-0000000000e3'),
  0,
  'owner''s finished workout is deleted'
);
select is(
  (select count(*)::int from workouts.sets where id = '00000000-0000-4000-8000-0000000000e6'),
  0,
  'sets cascade-delete with the workout'
);
select is(
  (select count(*)::int from pgmq.q_social_workout_events
    where message->>'name' = 'workout.deleted.v1'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-0000000000e3'
      and message->'payload'->>'userId' = '00000000-0000-0000-0000-0000000000e1'),
  1,
  'workout.deleted.v1 is published to social_workout_events with workoutId and userId'
);
select is(
  (select count(*)::int from pgmq.q_hevy_workout_events
    where message->>'name' = 'workout.deleted.v1'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-0000000000e3'),
  1,
  'and to hevy_workout_events, so a workout that waits is not sent (#21)'
);
select ok(
  (select (message->>'eventId') is not null and (message->>'occurredAt') is not null
    from pgmq.q_social_workout_events
    where message->>'name' = 'workout.deleted.v1'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-0000000000e3'
    limit 1),
  'event envelope carries eventId and occurredAt'
);

select * from finish();
rollback;
