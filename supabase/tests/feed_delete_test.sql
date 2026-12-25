begin;
select plan(18);

-- #10: workout.deleted.v1 removes the workout from social.feed_items.
-- Also runs against the cloud database, so only this test's own rows are looked at.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000010', 'ola10@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000010', 'follower10@example.com');
insert into social.follows (follower_id, followee_id) values
  ('bbbbbbbb-0000-4000-8000-000000000010', 'aaaaaaaa-0000-4000-8000-000000000010');

-- Queues one event. The event id ends in p_no, the workout id in p_workout.
create function pg_temp.send(
  p_no text, p_name text, p_workout text, p_occurred text,
  p_user text default 'aaaaaaaa-0000-4000-8000-000000000010'
) returns void language sql as $$
  select pgmq.send('social_workout_events', jsonb_build_object(
    'eventId', '00000000-0000-4000-8000-000000010' || p_no,
    'name', 'workout.' || p_name || '.v1',
    'occurredAt', p_occurred,
    'payload', jsonb_build_object('workoutId', 'dddddddd-0000-4000-8000-000000010' || p_workout, 'userId', p_user)
      || case when p_name = 'completed' then jsonb_build_object(
        'routineId', null, 'startedAt', '2026-12-10T17:00:00Z', 'endedAt', '2026-12-10T18:00:00Z',
        'notes', null, 'visibility', 'followers',
        'summary', '{"totalSets": 0, "totalVolumeKg": 0, "exercises": []}'::jsonb
      ) else '{}'::jsonb end
  ));
$$;
create function pg_temp.feed_rows(p_workout text) returns int language sql as $$
  select count(*)::int from social.feed_items
  where workout_id = ('dddddddd-0000-4000-8000-000000010' || p_workout)::uuid;
$$;
create function pg_temp.waiting() returns int language sql as $$
  select count(*)::int from pgmq.q_social_workout_events
  where message -> 'payload' ->> 'workoutId' like 'dddddddd-0000-4000-8000-000000010%';
$$;
create function pg_temp.visible_to(p_user text) returns int language plpgsql as $$
declare
  v_rows int;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*)::int into v_rows from social.feed_items
  where workout_id = 'dddddddd-0000-4000-8000-000000010101';
  reset role;
  return v_rows;
end;
$$;

-- Given a workout in the feed, when workout.deleted.v1 is handled, then it is gone from the feed.
-- Through the real publish and the real delete. Both get now() as their time here, which is the
-- same within one test transaction, so this also shows that the deletion wins a tie.
insert into workouts.workouts (id, user_id, started_at, ended_at, visibility) values
  ('dddddddd-0000-4000-8000-000000010101', 'aaaaaaaa-0000-4000-8000-000000000010', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'followers');
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000010", "role": "authenticated"}';
select workouts.publish_workouts_completed(array['dddddddd-0000-4000-8000-000000010101'::uuid]);
reset role;
create temp table completed as
  select message from pgmq.q_social_workout_events
  where message -> 'payload' ->> 'workoutId' = 'dddddddd-0000-4000-8000-000000010101';
select social.consume_workout_events(1000000);
select is(pg_temp.visible_to('bbbbbbbb-0000-4000-8000-000000000010'), 1, 'before the deletion a follower sees the workout');

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000010", "role": "authenticated"}';
delete from workouts.workouts where id = 'dddddddd-0000-4000-8000-000000010101';
reset role;
create temp table deleted as
  select message from pgmq.q_social_workout_events
  where message -> 'payload' ->> 'workoutId' = 'dddddddd-0000-4000-8000-000000010101';
select ok(social.consume_workout_events(1000000) >= 1, 'handling the deletion reports a changed feed row');
select is(pg_temp.visible_to('bbbbbbbb-0000-4000-8000-000000000010'), 0, 'the follower no longer sees it');
select is(pg_temp.visible_to('aaaaaaaa-0000-4000-8000-000000000010'), 0, 'nor does the owner');
select is(pg_temp.waiting(), 0, 'the handled deletion is gone from the queue');

-- Given a deleted workout, when an older workout.completed.v1 is late or repeated, then it stays away.
select pgmq.send('social_workout_events', message) from completed;
select pgmq.send('social_workout_events', message) from deleted;
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('101'), 0, 'both events delivered again: still gone');
select is(pg_temp.waiting(), 0, 'and the repeated events are gone from the queue');

select pg_temp.send('201', 'deleted', '201', '2026-12-10T19:00:00Z');
select social.consume_workout_events(1000000);
select pg_temp.send('202', 'completed', '201', '2026-12-10T18:00:00Z');
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('201'), 0, 'the deletion was handled first: the older workout.completed.v1 adds no row');

select pg_temp.send('203', 'deleted', '202', '2026-12-10T19:00:00Z');
select pg_temp.send('204', 'completed', '202', '2026-12-10T18:00:00Z');
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('202'), 0, 'the same in one run');

select pg_temp.send('205', 'deleted', '201', '2026-12-10T17:30:00Z');
select pg_temp.send('206', 'completed', '201', '2026-12-10T18:30:00Z');
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('201'), 0, 'an older deletion that comes late does not weaken the newest one');

-- A workout pushed again after the deletion (another phone had edits) is alive again.
select pg_temp.send('301', 'completed', '201', '2026-12-10T20:00:00Z');
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('201'), 1, 'a newer workout.completed.v1 puts the workout back');
select pg_temp.send('302', 'deleted', '201', '2026-12-10T19:30:00Z');
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('201'), 1, 'and a deletion older than that does not remove it');

-- A user can only remove their own workouts.
select pg_temp.send('401', 'completed', '401', '2026-12-10T18:00:00Z');
select pg_temp.send('402', 'deleted', '401', '2026-12-10T21:00:00Z', 'bbbbbbbb-0000-4000-8000-000000000010');
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('401'), 1, 'another user''s deletion with the same workout id removes nothing');
select pg_temp.send('403', 'deleted', '402', '2026-12-10T21:00:00Z', 'bbbbbbbb-0000-4000-8000-000000000010');
select pg_temp.send('404', 'completed', '402', '2026-12-10T18:00:00Z');
select social.consume_workout_events(1000000);
select is(pg_temp.feed_rows('402'), 1, 'nor does it keep the owner''s workout out of the feed');

-- Broken and unknown events wait for another try; an account that is gone is dropped.
select pg_temp.send('501', 'deleted', '501', null);
select pg_temp.send('502', 'renamed', '502', '2026-12-10T18:00:00Z');
select pg_temp.send('503', 'deleted', '503', '2026-12-10T18:00:00Z', 'eeeeeeee-0000-4000-8000-000000000010');
select social.consume_workout_events(1000000);
select results_eq(
  $$ select right(message -> 'payload' ->> 'workoutId', 3) from pgmq.q_social_workout_events
     where message -> 'payload' ->> 'workoutId' like 'dddddddd-0000-4000-8000-000000010%' order by 1 $$,
  $$ values ('501'), ('502') $$,
  'only the event without a time and the unknown one still wait'
);

-- Access.
select ok(
  not has_table_privilege('authenticated', 'social.deleted_workouts', 'select, insert, update, delete')
  and not has_table_privilege('anon', 'social.deleted_workouts', 'select, insert, update, delete')
  and (select relrowsecurity from pg_class where oid = 'social.deleted_workouts'::regclass),
  'app users have no access to social.deleted_workouts, and RLS is on'
);
select ok(
  not has_function_privilege('authenticated', 'social.consume_workout_events(integer)', 'execute')
  and not has_function_privilege('anon', 'social.consume_workout_events(integer)', 'execute'),
  'app users still cannot run the consumer'
);
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000010';
select is(
  (select count(*)::int from social.deleted_workouts where user_id = 'aaaaaaaa-0000-4000-8000-000000000010'), 0,
  'what is remembered about deletions goes away with the account'
);

select * from finish();
rollback;
