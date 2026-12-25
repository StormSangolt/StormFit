begin;
select plan(22);

-- #12: a published workout is published again when it changes, and only then.
-- Also runs against the cloud database, so only this test's own rows are looked at.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000012', 'ola12@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000012', 'follower12@example.com');
insert into social.follows (follower_id, followee_id) values
  ('bbbbbbbb-0000-4000-8000-000000000012', 'aaaaaaaa-0000-4000-8000-000000000012');
insert into workouts.exercises (id, name, type, is_custom, owner_id) values
  ('eeeeeeee-0000-4000-8000-000000000012', 'Test Pull Up', 'bodyweight_weighted', true, 'aaaaaaaa-0000-4000-8000-000000000012');
insert into workouts.body_measurements (id, user_id, measured_at, weight_kg) values
  ('cccccccc-0000-4000-8000-000000000012', 'aaaaaaaa-0000-4000-8000-000000000012', '2026-12-10T07:00:00Z', 83.4);
insert into workouts.routines (id, owner_id, name) values
  ('99999999-0000-4000-8000-000000000012', 'aaaaaaaa-0000-4000-8000-000000000012', 'Pull');
insert into workouts.workouts (id, user_id, routine_id, started_at, ended_at, notes, visibility) values
  ('dddddddd-0000-4000-8000-000000000112', 'aaaaaaaa-0000-4000-8000-000000000012', '99999999-0000-4000-8000-000000000012', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'Good', 'followers'),
  ('dddddddd-0000-4000-8000-000000000212', 'aaaaaaaa-0000-4000-8000-000000000012', null, '2026-12-11T17:00:00Z', '2026-12-11T18:00:00Z', null, 'private');
insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('dddddddd-0000-4000-8000-000000001112', 'dddddddd-0000-4000-8000-000000000112', 'eeeeeeee-0000-4000-8000-000000000012', 0);
insert into workouts.sets (id, workout_exercise_id, position, set_kind, weight_kg, reps, completed_at) values
  ('dddddddd-0000-4000-8000-000000011112', 'dddddddd-0000-4000-8000-000000001112', 0, 'warmup', null, 3, '2026-12-10T17:05:00Z'),
  ('dddddddd-0000-4000-8000-000000011212', 'dddddddd-0000-4000-8000-000000001112', 1, 'normal', null, 10, '2026-12-10T17:10:00Z');

-- Runs one statement as a signed-in user, like the app does.
create function pg_temp.as_user(p_user text, p_sql text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  execute p_sql;
  reset role;
end;
$$;
create function pg_temp.ola(p_sql text) returns void language sql as $$
  select pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000012', p_sql);
$$;
-- The app's call for one workout; returns how many events it sent.
create function pg_temp.publish(p_workout text, p_user text default 'aaaaaaaa-0000-4000-8000-000000000012')
returns int language plpgsql as $$
declare
  v_published int;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_published := workouts.publish_workouts_completed(array[p_workout::uuid]);
  reset role;
  return v_published;
end;
$$;
create function pg_temp.waiting(p_workout text) returns int language sql as $$
  select count(*)::int from pgmq.q_social_workout_events where message -> 'payload' ->> 'workoutId' = p_workout;
$$;
create function pg_temp.last_payload() returns jsonb language sql as $$
  select message -> 'payload' from pgmq.q_social_workout_events
  where message -> 'payload' ->> 'workoutId' = 'dddddddd-0000-4000-8000-000000000112' order by msg_id desc limit 1;
$$;
-- Runs the feed consumer. Everything in this test has the same now(), and the consumer keeps the
-- newest event, so the feed rows are made a little older first.
create function pg_temp.consume() returns void language plpgsql as $$
begin
  update social.feed_items set updated_at = updated_at - interval '1 minute'
  where user_id = 'aaaaaaaa-0000-4000-8000-000000000012';
  perform social.consume_workout_events(1000000);
end;
$$;
-- The workouts the follower sees in the feed, by the last three digits of the id.
create function pg_temp.follower_sees() returns text language plpgsql as $$
declare
  v_ids text;
begin
  perform set_config('request.jwt.claims', '{"sub": "bbbbbbbb-0000-4000-8000-000000000012", "role": "authenticated"}', true);
  set local role authenticated;
  select string_agg(right(workout_id::text, 3), ',' order by workout_id) into v_ids
  from social.feed_items where user_id = 'aaaaaaaa-0000-4000-8000-000000000012';
  reset role;
  return coalesce(v_ids, 'none');
end;
$$;

-- Given ola logs a workout as private, when a follower opens the feed, then it is not there.
select pg_temp.publish('dddddddd-0000-4000-8000-000000000112');
select pg_temp.publish('dddddddd-0000-4000-8000-000000000212');
select pg_temp.consume();
select is(pg_temp.follower_sees(), '112', 'the follower sees the open workout and not the private one');

-- Given an unchanged workout, then it gives no new event, whatever the body weight does.
select is(pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 0, 'an unchanged workout is not published again');
insert into workouts.body_measurements (id, user_id, measured_at, weight_kg) values
  ('cccccccc-0000-4000-8000-000000000112', 'aaaaaaaa-0000-4000-8000-000000000012', '2026-12-10T08:00:00Z', 60);
select pg_temp.ola($$ update workouts.workouts set title = 'Pull day', updated_at = now() where id = 'dddddddd-0000-4000-8000-000000000112' $$);
select pg_temp.ola($$ update workouts.sets set reps = 4 where id = 'dddddddd-0000-4000-8000-000000011112' $$);
select pg_temp.ola($$ delete from workouts.routines where id = '99999999-0000-4000-8000-000000000012' $$);
select is(
  pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 0,
  'nor after a new body weight, title or warm-up, or when its routine is deleted'
);
select is(pg_temp.waiting('dddddddd-0000-4000-8000-000000000112'), 0, 'and nothing is queued');

-- Given a published workout, when the note or a set changes, then there is one new event.
select pg_temp.ola($$ update workouts.workouts set notes = 'Better' where id = 'dddddddd-0000-4000-8000-000000000112' $$);
select is(pg_temp.waiting('dddddddd-0000-4000-8000-000000000112'), 0, 'the row alone does not publish: its sets may still be on their way');
select is(pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 1, 'a changed note is published');
select is(pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 0, 'once');
select is(pg_temp.last_payload() ->> 'notes', 'Better', 'with the new note');

select pg_temp.ola($$ update workouts.sets set reps = 20 where id = 'dddddddd-0000-4000-8000-000000011212' $$);
select is(pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 1, 'a changed set is published');
select ok(
  (pg_temp.last_payload() -> 'summary' ->> 'totalVolumeKg')::numeric between 20 * 55 and 20 * 65,
  'and its volume uses the vague body weight'
);
select is(
  (select array_agg(k order by k) from jsonb_object_keys(pg_temp.last_payload()) k),
  array['endedAt', 'notes', 'routineId', 'startedAt', 'summary', 'userId', 'visibility', 'workoutId'],
  'the event has the same fields as before'
);
select pg_temp.ola($$ insert into workouts.sets (id, workout_exercise_id, position, reps, completed_at)
  values ('dddddddd-0000-4000-8000-000000011312', 'dddddddd-0000-4000-8000-000000001112', 2, 8, '2026-12-10T17:20:00Z') $$);
select is(pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 1, 'an added set is published');
select pg_temp.ola($$ delete from workouts.sets where id = 'dddddddd-0000-4000-8000-000000011312' $$);
select is(pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 1, 'and so is a removed one');
select pg_temp.consume();

-- Given a published workout, when it is made private, then followers lose it at once, and get it back when it is opened.
-- Through an upsert of the whole row, like sync does.
select pg_temp.ola($$ insert into workouts.workouts (id, user_id, started_at, ended_at, notes, visibility)
  values ('dddddddd-0000-4000-8000-000000000112', 'aaaaaaaa-0000-4000-8000-000000000012', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'Better', 'private')
  on conflict (id) do update set visibility = excluded.visibility, notes = excluded.notes $$);
select is(pg_temp.waiting('dddddddd-0000-4000-8000-000000000112'), 1, 'making it private publishes without waiting for the app');
select is(pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 0, 'so the app''s own call has nothing to add');
select pg_temp.consume();
select is(pg_temp.follower_sees(), 'none', 'the follower no longer sees it');
select pg_temp.ola($$ update workouts.workouts set visibility = 'followers' where id = 'dddddddd-0000-4000-8000-000000000112' $$);
select is(pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 1, 'opening it again is published');
select pg_temp.consume();
select is(pg_temp.follower_sees(), '112', 'and the follower sees it again');

-- A workout published before this migration has no fingerprint: the app's next call publishes it.
update workouts.workouts set completed_published_content = null where id = 'dddddddd-0000-4000-8000-000000000112';
select is(pg_temp.publish('dddddddd-0000-4000-8000-000000000112'), 1, 'a workout with an unknown last event is published');

-- Access.
select pg_temp.ola($$ update workouts.workouts set notes = 'Secret' where id = 'dddddddd-0000-4000-8000-000000000112' $$);
select is(
  pg_temp.publish('dddddddd-0000-4000-8000-000000000112', 'bbbbbbbb-0000-4000-8000-000000000012'), 0,
  'another user cannot publish a changed workout'
);
select pg_temp.ola($$ update workouts.workouts set completed_published_content = 'forged' where id = 'dddddddd-0000-4000-8000-000000000112' $$);
select isnt(
  (select completed_published_content from workouts.workouts where id = 'dddddddd-0000-4000-8000-000000000112'),
  'forged', 'the app cannot write the fingerprint'
);
select ok(
  not has_function_privilege('authenticated', 'workouts.publish_workout_completed(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'workouts.completed_content(uuid)', 'execute')
  and not has_function_privilege('anon', 'workouts.publish_workouts_completed(uuid[])', 'execute'),
  'the inner functions are not open to app users'
);

select * from finish();
rollback;
