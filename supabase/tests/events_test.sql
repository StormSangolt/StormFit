begin;
select plan(4);

-- #175: queues in prod may already contain unconsumed messages, so assert deltas
-- rather than absolute totals. Seed a pre-existing message to cover that case
-- even on a clean local database.
do $$
begin
  perform pgmq.send(
    'social_workout_events',
    '{"eventId": "00000000-0000-4000-8000-000000000099", "name": "workout.deleted.v1", "occurredAt": "2026-12-10T18:00:00Z", "payload": {"workoutId": "00000000-0000-4000-8000-000000000098"}}'::jsonb
  );
end
$$;

create temp table _events_test_before as
select
  (select count(*)::int from pgmq.q_social_workout_events) as social_count;

select lives_ok(
  $$ select events.publish('workout.completed.v1', '{"workoutId": "00000000-0000-0000-0000-000000000001"}') $$,
  'publishing a versioned event works'
);
select events.publish('workout.completed.v2', '{"workoutId": "00000000-0000-0000-0000-000000000001"}');
select is(
  -- Only this message: the scheduled consumer (#9) may empty the rest of the queue meanwhile.
  (select count(*)::int from pgmq.q_social_workout_events
    where message -> 'payload' ->> 'workoutId' = '00000000-0000-0000-0000-000000000001'),
  1,
  'workout.completed.v2 adds one message to social_workout_events even with pre-existing messages, and v1 none (#270)'
);
select is(
  -- Only this message: the scheduled consumer (#19) may empty the rest of the queue meanwhile.
  (select count(*)::int from pgmq.q_hevy_workout_events
    where message -> 'payload' ->> 'workoutId' = '00000000-0000-0000-0000-000000000001'),
  1,
  'workout.completed.v1 adds one message to hevy_workout_events, and v2 none (#270)'
);
select results_eq(
  $$ select message ->> 'name' from pgmq.q_social_workout_events
     where message -> 'payload' ->> 'workoutId' = '00000000-0000-0000-0000-000000000001'
     union all
     select message ->> 'name' from pgmq.q_hevy_workout_events
     where message -> 'payload' ->> 'workoutId' = '00000000-0000-0000-0000-000000000001' $$,
  $$ values ('workout.completed.v2'), ('workout.completed.v1') $$,
  'social gets v2 and hevy gets v1'
);

select * from finish();
rollback;
