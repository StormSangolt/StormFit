begin;
select plan(23);

-- #9: workout.completed.v1 becomes exactly one row in social.feed_items.
-- Also runs against the cloud database, so only this test's own rows are looked at.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000009', 'ola9@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000009', 'follower9@example.com'),
  ('cccccccc-0000-4000-8000-000000000009', 'stranger9@example.com');
insert into social.follows (follower_id, followee_id) values
  ('bbbbbbbb-0000-4000-8000-000000000009', 'aaaaaaaa-0000-4000-8000-000000000009');

create function pg_temp.event(
  p_event text, p_workout text, p_user text default 'aaaaaaaa-0000-4000-8000-000000000009',
  p_visibility text default 'followers', p_notes text default 'test9', p_occurred text default '2026-12-10T18:00:00Z'
) returns jsonb language sql as $$
  select jsonb_build_object(
    'eventId', p_event, 'name', 'workout.completed.v1', 'occurredAt', p_occurred,
    'payload', jsonb_build_object(
      'workoutId', p_workout, 'userId', p_user, 'routineId', null,
      'startedAt', '2026-12-10T17:00:00Z', 'endedAt', '2026-12-10T18:00:00Z',
      'notes', p_notes, 'visibility', p_visibility,
      'summary', '{"totalSets": 0, "totalVolumeKg": 0, "exercises": []}'::jsonb
    )
  );
$$;
create function pg_temp.feed_rows(p_workout text) returns int language sql as $$
  select count(*)::int from social.feed_items where workout_id = p_workout::uuid;
$$;
create function pg_temp.waiting() returns int language sql as $$
  select count(*)::int from pgmq.q_social_workout_events
  where message ->> 'name' = 'workout.completed.v1' and message::text like '%test9%';
$$;
-- This test's workouts that a user can read, by the last three digits of the id.
create function pg_temp.visible_to(p_user text) returns text language plpgsql as $$
declare
  v_ids text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select string_agg(right(workout_id::text, 3), ',' order by workout_id) into v_ids
  from social.feed_items
  where workout_id::text like 'dddddddd-0000-4000-8000-%' and user_id = 'aaaaaaaa-0000-4000-8000-000000000009';
  reset role;
  return coalesce(v_ids, 'none');
end;
$$;

-- Through the real publish.
insert into workouts.workouts (id, user_id, started_at, ended_at, notes, visibility) values
  ('dddddddd-0000-4000-8000-000000000109', 'aaaaaaaa-0000-4000-8000-000000000009', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'test9', 'followers');
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000009", "role": "authenticated"}';
select workouts.publish_workouts_completed(array['dddddddd-0000-4000-8000-000000000109'::uuid]);
reset role;
create temp table published as
  select message from pgmq.q_social_workout_events
  where message -> 'payload' ->> 'workoutId' = 'dddddddd-0000-4000-8000-000000000109';

select ok(social.consume_workout_events(1000000) >= 1, 'handling the event reports a new feed row');
select results_eq(
  $$ select user_id, started_at, ended_at, notes, visibility, summary from social.feed_items
     where workout_id = 'dddddddd-0000-4000-8000-000000000109' $$,
  $$ select 'aaaaaaaa-0000-4000-8000-000000000009'::uuid, '2026-12-10T17:00:00Z'::timestamptz,
       '2026-12-10T18:00:00Z'::timestamptz, 'test9'::text, 'followers'::text, message -> 'payload' -> 'summary' from published $$,
  'the feed row has the times, notes, visibility and summary of the event'
);
select is(pg_temp.waiting(), 0, 'the handled event is gone from the queue');
select is(
  (select count(*)::int from pgmq.a_social_workout_events where message::text like '%test9%'), 0,
  'and its notes are not kept in the archive'
);

-- Given a workout.completed.v1, when it is handled twice, then there is exactly one row in the feed.
select pgmq.send('social_workout_events', message) from published;
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('dddddddd-0000-4000-8000-000000000109'), 1, 'the same event delivered again: still exactly one row');
select is(pg_temp.waiting(), 0, 'and the repeated event is gone from the queue');

select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000901', 'dddddddd-0000-4000-8000-000000000209'))
from generate_series(1, 2);
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('dddddddd-0000-4000-8000-000000000209'), 1, 'delivered twice in one run: exactly one row');

delete from social.feed_items where workout_id = 'dddddddd-0000-4000-8000-000000000209';
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000901', 'dddddddd-0000-4000-8000-000000000209'));
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('dddddddd-0000-4000-8000-000000000209'), 0, 'a repeated event does not bring back a removed row');

-- Another event about the same workout: the newest one wins, whatever order they arrive in.
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000911', 'dddddddd-0000-4000-8000-000000000309', p_notes => 'test9 newest', p_occurred => '2026-12-10T19:00:00Z'));
select social.consume_workout_events(1000000);
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000912', 'dddddddd-0000-4000-8000-000000000309', p_notes => 'test9 older'));
select social.consume_workout_events(1000000);
select results_eq(
  $$ select notes from social.feed_items where workout_id = 'dddddddd-0000-4000-8000-000000000309' $$,
  $$ values ('test9 newest'::text) $$,
  'an older event that arrives late neither adds a row nor changes the newer one'
);
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000913', 'dddddddd-0000-4000-8000-000000000309', p_visibility => 'private', p_occurred => '2026-12-10T20:00:00Z'));
select social.consume_workout_events(1000000);
select results_eq(
  $$ select visibility from social.feed_items where workout_id = 'dddddddd-0000-4000-8000-000000000309' $$,
  $$ values ('private'::text) $$,
  'a newer event updates the one row'
);
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000914', 'dddddddd-0000-4000-8000-000000000309', 'cccccccc-0000-4000-8000-000000000009', p_notes => 'test9 stolen', p_occurred => '2026-12-10T21:00:00Z'));
select social.consume_workout_events(1000000);
select results_eq(
  $$ select user_id, notes from social.feed_items where workout_id = 'dddddddd-0000-4000-8000-000000000309' $$,
  $$ values ('aaaaaaaa-0000-4000-8000-000000000009'::uuid, 'test9'::text) $$,
  'another user''s event with the same workout id does not change the row'
);

-- Private workouts are not visible to others. By now: 109 for followers, 309 private.
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000921', 'dddddddd-0000-4000-8000-000000000409', p_visibility => 'private'));
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000922', 'dddddddd-0000-4000-8000-000000000509', p_visibility => 'public'));
select social.consume_workout_events(1000000);
select is(pg_temp.visible_to('aaaaaaaa-0000-4000-8000-000000000009'), '109,309,409,509', 'the owner sees all their own workouts');
select is(pg_temp.visible_to('bbbbbbbb-0000-4000-8000-000000000009'), '109,509', 'an accepted follower does not see the private ones');
select is(pg_temp.visible_to('cccccccc-0000-4000-8000-000000000009'), 'none', 'someone who does not follow sees nothing');

-- An event for an account that is gone.
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000931', 'dddddddd-0000-4000-8000-000000000609', 'eeeeeeee-0000-4000-8000-000000000009'));
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('dddddddd-0000-4000-8000-000000000609') + pg_temp.waiting(), 0, 'an event for a deleted account is dropped');

-- workout.deleted.v1 is not handled yet (#10) and must not be lost.
select pgmq.send('social_workout_events', '{"eventId": "00000000-0000-4000-8000-000000000941", "name": "workout.deleted.v1", "occurredAt": "2026-12-10T18:00:00Z", "payload": {"workoutId": "dddddddd-0000-4000-8000-000000000109", "userId": "aaaaaaaa-0000-4000-8000-000000000009"}}'::jsonb);
select social.consume_workout_events(1000000);
select results_eq(
  $$ select read_ct from pgmq.q_social_workout_events where message ->> 'eventId' = '00000000-0000-4000-8000-000000000941' $$,
  $$ values (0) $$,
  'workout.deleted.v1 is left untouched in the queue'
);

-- A broken message does not stop the others, and is set aside after 60 tries.
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000951', 'dddddddd-0000-4000-8000-000000000709', p_visibility => 'unknown'));
select pgmq.send('social_workout_events', pg_temp.event('00000000-0000-4000-8000-000000000952', 'dddddddd-0000-4000-8000-000000000809'));
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('dddddddd-0000-4000-8000-000000000809'), 1, 'the event after a broken one is handled');
select is(pg_temp.waiting(), 1, 'the broken one waits for another try');
update pgmq.q_social_workout_events set read_ct = 58, vt = now() - interval '1 second' where message ->> 'eventId' = '00000000-0000-4000-8000-000000000951';
select social.consume_workout_events(1000000);
select is(pg_temp.waiting(), 1, 'it still waits after 59 tries');
update pgmq.q_social_workout_events set vt = now() - interval '1 second' where message ->> 'eventId' = '00000000-0000-4000-8000-000000000951';
select social.consume_workout_events(1000000);
select is(pg_temp.waiting(), 0, 'after the 60th try it no longer waits');
select is(
  (select count(*)::int from pgmq.a_social_workout_events where message ->> 'eventId' = '00000000-0000-4000-8000-000000000951'), 1,
  'but is kept in the archive'
);

select ok(
  not has_function_privilege('authenticated', 'social.consume_workout_events(integer)', 'execute')
  and not has_function_privilege('anon', 'social.consume_workout_events(integer)', 'execute'),
  'app users cannot run the consumer'
);
select is(
  (select count(*)::int from cron.job where jobname = 'social-consume-workout-events' and active), 1,
  'the consumer is scheduled once'
);

select * from finish();
rollback;
