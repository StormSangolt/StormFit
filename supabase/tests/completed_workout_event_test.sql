begin;
select plan(17);

-- Seed a pre-existing unconsumed message on each queue so assertions stay safe
-- against non-empty queues (#175).
do $$
begin
  perform pgmq.send(
    'social_workout_events',
    '{"eventId": "00000000-0000-4000-8000-000000000f00", "name": "workout.completed.v1", "occurredAt": "2026-12-10T16:00:00Z", "payload": {"workoutId": "00000000-0000-4000-8000-000000000fff"}}'::jsonb
  );
  perform pgmq.send(
    'hevy_workout_events',
    '{"eventId": "00000000-0000-4000-8000-000000000f01", "name": "workout.completed.v1", "occurredAt": "2026-12-10T16:00:00Z", "payload": {"workoutId": "00000000-0000-4000-8000-000000000fff"}}'::jsonb
  );
end
$$;

-- #37: publishing a finished workout is idempotent, and delivers v1 to hevy and v2 to social (#270).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000f11', 'owner37@example.com'),
  ('00000000-0000-0000-0000-000000000f12', 'other37@example.com');

-- Deterministic custom exercises owned by owner37 so names stay fixed regardless of library updates.
insert into workouts.exercises (id, name, type, is_custom, owner_id) values
  ('00000000-0000-4000-8000-000000000f21', 'Test Bench Press', 'weight_reps', true, '00000000-0000-0000-0000-000000000f11'),
  ('00000000-0000-4000-8000-000000000f22', 'Test Row', 'weight_reps', true, '00000000-0000-0000-0000-000000000f11'),
  ('00000000-0000-4000-8000-000000000f23', 'Test Assisted Pull Up', 'bodyweight_assisted', true, '00000000-0000-0000-0000-000000000f11');

-- Finished workout (f31) and active/unfinished workout (f32).
insert into workouts.workouts (id, user_id, started_at, ended_at, notes, visibility) values
  ('00000000-0000-4000-8000-000000000f31', '00000000-0000-0000-0000-000000000f11', '2026-12-17T17:00:00Z', '2026-12-17T18:00:00Z', 'Strong session', 'followers'),
  ('00000000-0000-4000-8000-000000000f32', '00000000-0000-0000-0000-000000000f11', '2026-12-17T19:00:00Z', null, null, 'followers');

insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('00000000-0000-4000-8000-000000000f41', '00000000-0000-4000-8000-000000000f31', '00000000-0000-4000-8000-000000000f21', 0),
  ('00000000-0000-4000-8000-000000000f42', '00000000-0000-4000-8000-000000000f31', '00000000-0000-4000-8000-000000000f22', 1),
  ('00000000-0000-4000-8000-000000000f43', '00000000-0000-4000-8000-000000000f31', '00000000-0000-4000-8000-000000000f23', 2);

-- 1 warmup (excluded), 2 working sets (100x5 + 105x5 = 1025), 1 incomplete set (excluded), 1 row set (60x10 = 600),
-- 1 assisted pull-up set (30x8: a working set, but assistance weight is not volume, #293).
-- Expected summary: totalSets = 4, totalVolumeKg = 1625, exercises = [Bench: 2, Row: 1, Assisted: 1].
insert into workouts.sets (id, workout_exercise_id, position, set_kind, weight_kg, reps, completed_at) values
  ('00000000-0000-4000-8000-000000000f51', '00000000-0000-4000-8000-000000000f41', 0, 'warmup', 60, 10, '2026-12-17T17:05:00Z'),
  ('00000000-0000-4000-8000-000000000f52', '00000000-0000-4000-8000-000000000f41', 1, 'normal', 100, 5, '2026-12-17T17:10:00Z'),
  ('00000000-0000-4000-8000-000000000f53', '00000000-0000-4000-8000-000000000f41', 2, 'failure', 105, 5, '2026-12-17T17:15:00Z'),
  ('00000000-0000-4000-8000-000000000f54', '00000000-0000-4000-8000-000000000f41', 3, 'normal', 105, 5, null),
  ('00000000-0000-4000-8000-000000000f55', '00000000-0000-4000-8000-000000000f42', 0, 'normal', 60, 10, '2026-12-17T17:25:00Z'),
  ('00000000-0000-4000-8000-000000000f56', '00000000-0000-4000-8000-000000000f43', 0, 'normal', 30, 8, '2026-12-17T17:35:00Z');

-- 0. anon cannot execute publish_workouts_completed.
select ok(
  not has_function_privilege('anon', 'workouts.publish_workouts_completed(uuid[])', 'execute'),
  'anon cannot execute workouts.publish_workouts_completed'
);

-- 1. Another user cannot publish owner's workout.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f12", "role": "authenticated"}';
select is(
  workouts.publish_workouts_completed(array['00000000-0000-4000-8000-000000000f31'::uuid]),
  0,
  'another user cannot publish the owner''s workout'
);
reset role;

select is(
  (select count(*)::int from pgmq.q_social_workout_events
    where message->>'name' = 'workout.completed.v2'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f31'),
  0,
  'denied publish enqueues no social event'
);

-- 2. Unfinished workout is not published.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f11", "role": "authenticated"}';
select is(
  workouts.publish_workouts_completed(array['00000000-0000-4000-8000-000000000f32'::uuid]),
  0,
  'unfinished workout returns 0 published'
);
reset role;

select is(
  (select count(*)::int from pgmq.q_social_workout_events
    where message->>'name' = 'workout.completed.v2'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f32'),
  0,
  'unfinished workout enqueues no event'
);

-- 3. Owner publishes finished workout -> 1 event in both social and hevy queues with full summary.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f11", "role": "authenticated"}';
select is(
  workouts.publish_workouts_completed(array[
    '00000000-0000-4000-8000-000000000f31'::uuid,
    '00000000-0000-4000-8000-000000000f31'::uuid
  ]),
  1,
  'first publish returns 1 even when workout id is duplicated in the input array'
);
reset role;

select is(
  (select count(*)::int from pgmq.q_social_workout_events
    where message->>'name' = 'workout.completed.v2'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f31'),
  1,
  'workout.completed.v2 is queued once in social_workout_events'
);

select is(
  (select count(*)::int from pgmq.q_hevy_workout_events
    where message->>'name' = 'workout.completed.v3'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f31'),
  1,
  'workout.completed.v3 is queued once in hevy_workout_events'
);

select ok(
  (select
    (message->>'eventId') is not null
    and (message->>'occurredAt') is not null
    and message->'payload'->>'userId' = '00000000-0000-0000-0000-000000000f11'
    and (message->'payload'->'routineId') = 'null'::jsonb
    and (message->'payload'->>'startedAt')::timestamptz = '2026-12-17T17:00:00Z'::timestamptz
    and (message->'payload'->>'endedAt')::timestamptz = '2026-12-17T18:00:00Z'::timestamptz
    and message->'payload'->>'notes' = 'Strong session'
    and message->'payload'->>'visibility' = 'followers'
    and (message->'payload'->'summary'->>'totalSets')::int = 4
    and (message->'payload'->'summary'->>'totalVolumeKg')::numeric = 1625
    and message->'payload'->'summary'->'exercises' = jsonb_build_array(
      jsonb_build_object('exerciseId', '00000000-0000-4000-8000-000000000f21', 'name', 'Test Bench Press', 'sets', 2),
      jsonb_build_object('exerciseId', '00000000-0000-4000-8000-000000000f22', 'name', 'Test Row', 'sets', 1),
      jsonb_build_object('exerciseId', '00000000-0000-4000-8000-000000000f23', 'name', 'Test Assisted Pull Up', 'sets', 1)
    )
    from pgmq.q_social_workout_events
    where message->>'name' = 'workout.completed.v2'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f31'
    limit 1),
  'payload has what v1 has, with working sets, volume (assisted excluded) and ordered exercises'
);

select is(
  (select jsonb_build_object('payload', (message->'payload') - 'exercises' - 'title') from pgmq.q_hevy_workout_events
    where message->>'name' = 'workout.completed.v3'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f31'
    limit 1),
  (select jsonb_build_object('payload', (message->'payload') - 'exercises') from pgmq.q_social_workout_events
    where message->>'name' = 'workout.completed.v2'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f31'
    limit 1),
  'apart from the exercises and the title, v2 to social says the same as v3 to hevy'
);

-- 4. Re-syncing the workout via PostgREST-style upsert (INSERT ... ON CONFLICT DO UPDATE)
-- cannot reset completed_published_at, and publishing an unchanged workout again sends nothing.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f11", "role": "authenticated"}';
insert into workouts.workouts (id, user_id, started_at, ended_at, notes, visibility, completed_published_at)
values ('00000000-0000-4000-8000-000000000f31', '00000000-0000-0000-0000-000000000f11', '2026-12-17T17:00:00Z', '2026-12-17T18:00:00Z', 'Strong session', 'followers', null)
on conflict (id) do update
  set notes = excluded.notes,
      completed_published_at = excluded.completed_published_at;
select is(
  workouts.publish_workouts_completed(array['00000000-0000-4000-8000-000000000f31'::uuid]),
  0,
  'publishing an unchanged workout again returns 0 even after authenticated upsert attempted to clear completed_published_at'
);
reset role;

select ok(
  (select completed_published_at is not null from workouts.workouts
    where id = '00000000-0000-4000-8000-000000000f31'),
  'authenticated upsert cannot clear completed_published_at'
);

select is(
  (select count(*)::int from pgmq.q_social_workout_events
    where message->>'name' = 'workout.completed.v2'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f31'),
  1,
  'social_workout_events still holds exactly one workout.completed.v2 after second sync'
);

select is(
  (select count(*)::int from pgmq.q_hevy_workout_events
    where message->>'name' = 'workout.completed.v3'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f31'),
  1,
  'hevy_workout_events still holds exactly one workout.completed.v3 after second sync'
);

-- 5. Authenticated insert cannot forge completed_published_at to suppress publishing.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f11", "role": "authenticated"}';
insert into workouts.workouts (id, user_id, started_at, ended_at, visibility, completed_published_at) values
  ('00000000-0000-4000-8000-000000000f33', '00000000-0000-0000-0000-000000000f11', '2026-12-17T20:00:00Z', '2026-12-17T20:30:00Z', 'private', '2026-12-17T20:31:00Z');
reset role;

select ok(
  (select completed_published_at is null from workouts.workouts
    where id = '00000000-0000-4000-8000-000000000f33'),
  'authenticated insert forces completed_published_at to null'
);

-- 6. Workout with no exercises publishes an empty exercises array (never null).
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-000000000f11", "role": "authenticated"}';
select is(
  workouts.publish_workouts_completed(array['00000000-0000-4000-8000-000000000f33'::uuid]),
  1,
  'finished workout with no exercises still publishes cleanly'
);
reset role;

select ok(
  (select
    (message->'payload'->'summary'->>'totalSets')::int = 0
    and (message->'payload'->'summary'->>'totalVolumeKg')::numeric = 0
    and message->'payload'->'summary'->'exercises' = '[]'::jsonb
    from pgmq.q_social_workout_events
    where message->>'name' = 'workout.completed.v2'
      and message->'payload'->>'workoutId' = '00000000-0000-4000-8000-000000000f33'
    limit 1),
  'empty workout publishes zero totals and empty exercises array'
);

select * from finish();
rollback;
