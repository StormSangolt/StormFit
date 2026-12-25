begin;
select plan(20);

-- #19: workout.completed.v3 becomes exactly one job in hevy.sync_jobs when Hevy sync is on.
-- Also runs against the cloud database, so only this test's own rows are looked at.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000019', 'sync-on19@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000019', 'sync-off19@example.com'),
  ('cccccccc-0000-4000-8000-000000000019', 'no-key19@example.com');
insert into hevy.links (user_id, vault_secret_id, enabled, created_at) values
  ('aaaaaaaa-0000-4000-8000-000000000019', '00000000-0000-4000-8000-000000001901', true, '2026-12-01T00:00:00Z'),
  ('bbbbbbbb-0000-4000-8000-000000000019', '00000000-0000-4000-8000-000000001902', false, '2026-12-01T00:00:00Z');

create function pg_temp.event(p_event text, p_workout text, p_user text) returns jsonb language sql as $$
  select jsonb_build_object(
    'eventId', p_event, 'name', 'workout.completed.v3', 'occurredAt', '2026-12-10T18:00:00Z',
    'payload', jsonb_build_object('workoutId', p_workout, 'userId', p_user, 'endedAt', '2026-12-10T18:00:00Z', 'notes', 'test19')
  );
$$;
create function pg_temp.jobs(p_workout text) returns int language sql as $$
  select count(*)::int from hevy.sync_jobs where workout_id = p_workout::uuid;
$$;
create function pg_temp.waiting() returns int language sql as $$
  select count(*)::int from pgmq.q_hevy_workout_events where message::text like '%test19%';
$$;

-- Sync is on, through the real publish.
insert into workouts.workouts (id, user_id, started_at, ended_at, notes) values
  ('aaaaaaaa-0000-4000-8000-000000000119', 'aaaaaaaa-0000-4000-8000-000000000019', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'test19');
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000019", "role": "authenticated"}';
select workouts.publish_workouts_completed(array['aaaaaaaa-0000-4000-8000-000000000119'::uuid]);
reset role;
create temp table published as
  select message from pgmq.q_hevy_workout_events
  where message -> 'payload' ->> 'workoutId' = 'aaaaaaaa-0000-4000-8000-000000000119';

select ok(hevy.consume_workout_events(1000000) >= 1, 'handling the event reports a new job');
select results_eq(
  $$ select user_id, status, attempts from hevy.sync_jobs where workout_id = 'aaaaaaaa-0000-4000-8000-000000000119' $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000019'::uuid, 'queued', 0) $$,
  'sync on: the workout has one queued job for its owner'
);
select is(
  (select payload from hevy.sync_jobs where workout_id = 'aaaaaaaa-0000-4000-8000-000000000119'),
  (select message -> 'payload' from published),
  'the job keeps the whole event payload'
);
select is(pg_temp.waiting(), 0, 'the handled event is gone from the queue');
select is(
  (select count(*)::int from pgmq.a_hevy_workout_events where message::text like '%test19%'), 0,
  'and its notes are not kept in the archive'
);

-- The same event again, also after the job has moved on.
update hevy.sync_jobs set status = 'succeeded', attempts = 1, payload = null where workout_id = 'aaaaaaaa-0000-4000-8000-000000000119';
select pgmq.send('hevy_workout_events', message) from published;
select pgmq.send('hevy_workout_events', message) from published;
select hevy.consume_workout_events(1000000);
select is(pg_temp.jobs('aaaaaaaa-0000-4000-8000-000000000119'), 1, 'the same event delivered again: still exactly one job');
select is(
  (select status from hevy.sync_jobs where workout_id = 'aaaaaaaa-0000-4000-8000-000000000119'), 'succeeded',
  'and it is not queued again'
);
select is(
  (select payload from hevy.sync_jobs where workout_id = 'aaaaaaaa-0000-4000-8000-000000000119'), null,
  'and a payload cleared after success is not filled in again'
);

-- The same event twice in one run, and a second event about the same workout.
select pgmq.send('hevy_workout_events', pg_temp.event(e, 'aaaaaaaa-0000-4000-8000-000000000219', 'aaaaaaaa-0000-4000-8000-000000000019'))
from unnest(array['00000000-0000-4000-8000-000000001911', '00000000-0000-4000-8000-000000001911', '00000000-0000-4000-8000-000000001912']) e;
select hevy.consume_workout_events(1000000);
select is(pg_temp.jobs('aaaaaaaa-0000-4000-8000-000000000219'), 1, 'two deliveries and a second event in one run make exactly one job');

-- Sync is off, or was never set up.
select pgmq.send('hevy_workout_events', pg_temp.event('00000000-0000-4000-8000-000000001921', 'bbbbbbbb-0000-4000-8000-000000000119', 'bbbbbbbb-0000-4000-8000-000000000019'));
select pgmq.send('hevy_workout_events', pg_temp.event('00000000-0000-4000-8000-000000001922', 'cccccccc-0000-4000-8000-000000000119', 'cccccccc-0000-4000-8000-000000000019'));
select hevy.consume_workout_events(1000000);
select is(pg_temp.jobs('bbbbbbbb-0000-4000-8000-000000000119'), 0, 'sync off: no job');
select is(pg_temp.jobs('cccccccc-0000-4000-8000-000000000119'), 0, 'no Hevy key: no job');
select is(pg_temp.waiting(), 0, 'those events are handled, not left waiting');

update hevy.links set enabled = true where user_id = 'bbbbbbbb-0000-4000-8000-000000000019';
select pgmq.send('hevy_workout_events', pg_temp.event('00000000-0000-4000-8000-000000001921', 'bbbbbbbb-0000-4000-8000-000000000119', 'bbbbbbbb-0000-4000-8000-000000000019'));
select hevy.consume_workout_events(1000000);
select is(pg_temp.jobs('bbbbbbbb-0000-4000-8000-000000000119'), 0, 'an event handled while sync was off makes no job when it is delivered again');

-- A broken message does not stop the others, and is set aside after 60 tries.
select pgmq.send('hevy_workout_events', pg_temp.event('not-a-uuid', 'aaaaaaaa-0000-4000-8000-000000000319', 'aaaaaaaa-0000-4000-8000-000000000019'));
select pgmq.send('hevy_workout_events', pg_temp.event('00000000-0000-4000-8000-000000001931', 'aaaaaaaa-0000-4000-8000-000000000419', 'aaaaaaaa-0000-4000-8000-000000000019'));
select hevy.consume_workout_events(1000000);
select is(pg_temp.jobs('aaaaaaaa-0000-4000-8000-000000000419'), 1, 'the event after a broken one is handled');
select is(pg_temp.waiting(), 1, 'the broken one waits for another try');
update pgmq.q_hevy_workout_events set read_ct = 58, vt = now() - interval '1 second' where message::text like '%test19%';
select hevy.consume_workout_events(1000000);
select is(pg_temp.waiting(), 1, 'it still waits after 59 tries');
update pgmq.q_hevy_workout_events set vt = now() - interval '1 second' where message::text like '%test19%';
select hevy.consume_workout_events(1000000);
select is(pg_temp.waiting(), 0, 'after the 60th try it no longer waits');
select is(
  (select count(*)::int from pgmq.a_hevy_workout_events where message::text like '%test19%'), 1,
  'but is kept in the archive'
);

select ok(
  not has_function_privilege('authenticated', 'hevy.consume_workout_events(integer)', 'execute')
  and not has_function_privilege('anon', 'hevy.consume_workout_events(integer)', 'execute'),
  'app users cannot run the consumer'
);
select is(
  (select count(*)::int from cron.job where jobname = 'hevy-consume-workout-events' and active), 1,
  'the consumer is scheduled once'
);

select * from finish();
rollback;
