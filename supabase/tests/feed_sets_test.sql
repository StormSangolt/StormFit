begin;
select plan(27);

-- #270: workout.completed.v2 brings the sets to the feed, and hevy-sync notices nothing.
-- Also runs against the cloud database, so only this test's own rows are looked at.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000270', 'ola270@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000270', 'follower270@example.com'),
  ('cccccccc-0000-4000-8000-000000000270', 'stranger270@example.com');
insert into social.follows (follower_id, followee_id) values
  ('bbbbbbbb-0000-4000-8000-000000000270', 'aaaaaaaa-0000-4000-8000-000000000270');
insert into workouts.exercises (id, name, type, is_custom, owner_id) values
  ('eeeeeeee-0000-4000-8000-000000000270', 'Test Press', 'weight_reps', true, 'aaaaaaaa-0000-4000-8000-000000000270'),
  ('eeeeeeee-0000-4000-8000-000000000271', 'Test Run', 'distance_duration', true, 'aaaaaaaa-0000-4000-8000-000000000270'),
  ('eeeeeeee-0000-4000-8000-000000000272', 'Test Skipped', 'reps_only', true, 'aaaaaaaa-0000-4000-8000-000000000270');
insert into workouts.body_measurements (id, user_id, measured_at, weight_kg) values
  ('cccccccc-0000-4000-8000-000000000271', 'aaaaaaaa-0000-4000-8000-000000000270', '2026-12-10T07:00:00Z', 83.4);
-- 1 is the workout under test, 2 is private, 3 is deleted later, 4 has a change that is not published.
insert into workouts.workouts (id, user_id, started_at, ended_at, notes, visibility)
select ('dddddddd-0000-4000-8000-00000027000' || n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000270',
  '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'Good',
  (case n when 2 then 'private' else 'followers' end)::workouts.visibility
from generate_series(1, 4) n;
insert into workouts.workout_exercises (id, workout_id, exercise_id, position, notes) values
  ('dddddddd-0000-4000-8000-000000270011', 'dddddddd-0000-4000-8000-000000270001', 'eeeeeeee-0000-4000-8000-000000000271', 1, null),
  ('dddddddd-0000-4000-8000-000000270012', 'dddddddd-0000-4000-8000-000000270001', 'eeeeeeee-0000-4000-8000-000000000270', 0, 'Sore shoulder'),
  ('dddddddd-0000-4000-8000-000000270013', 'dddddddd-0000-4000-8000-000000270001', 'eeeeeeee-0000-4000-8000-000000000272', 2, null),
  ('dddddddd-0000-4000-8000-000000270014', 'dddddddd-0000-4000-8000-000000270004', 'eeeeeeee-0000-4000-8000-000000000270', 0, null);
insert into workouts.sets (id, workout_exercise_id, position, set_kind, weight_kg, reps, duration_s, distance_m, completed_at) values
  ('dddddddd-0000-4000-8000-000000270112', 'dddddddd-0000-4000-8000-000000270012', 1, 'normal', 102.5, 5, null, null, '2026-12-10T17:10:00Z'),
  ('dddddddd-0000-4000-8000-000000270111', 'dddddddd-0000-4000-8000-000000270012', 0, 'warmup', 60, 10, null, null, '2026-12-10T17:05:00Z'),
  ('dddddddd-0000-4000-8000-000000270113', 'dddddddd-0000-4000-8000-000000270012', 2, 'normal', 110, 1, null, null, null),
  ('dddddddd-0000-4000-8000-000000270114', 'dddddddd-0000-4000-8000-000000270011', 0, 'failure', null, null, 1500, 5000, '2026-12-10T17:40:00Z'),
  ('dddddddd-0000-4000-8000-000000270115', 'dddddddd-0000-4000-8000-000000270013', 0, 'normal', null, 12, null, null, null),
  ('dddddddd-0000-4000-8000-000000270116', 'dddddddd-0000-4000-8000-000000270014', 0, 'normal', 50, 5, null, null, '2026-12-10T17:10:00Z');

-- Runs one statement as a signed-in user, like the app does.
create function pg_temp.as_user(p_user text, p_sql text) returns text language plpgsql as $$
declare
  v_answer text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  execute p_sql into v_answer;
  reset role;
  return v_answer;
end;
$$;
-- The app's call for workout p_n; returns how many were published.
create function pg_temp.publish(p_n int) returns int language sql as $$
  select pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000270',
    format('select workouts.publish_workouts_completed(array[%L::uuid])', 'dddddddd-0000-4000-8000-00000027000' || p_n))::int;
$$;
-- What waits in a queue for this test's workouts: version and the last digit of the workout id.
create function pg_temp.waiting(p_queue text) returns text language plpgsql as $$
declare
  v_events text;
begin
  execute format($q$ select string_agg(right(message ->> 'name', 2) || ':' || right(message -> 'payload' ->> 'workoutId', 1), ' ' order by msg_id)
    from pgmq.%I where message -> 'payload' ->> 'workoutId' like 'dddddddd-0000-4000-8000-00000027000_' $q$, p_queue) into v_events;
  return coalesce(v_events, 'none');
end;
$$;
-- Runs both consumers. Everything here has the same now() and the feed keeps the newest event, so
-- the feed rows are made a little older first.
create function pg_temp.consume() returns void language plpgsql as $$
begin
  update social.feed_items set updated_at = updated_at - interval '1 minute' where user_id = 'aaaaaaaa-0000-4000-8000-000000000270';
  perform social.consume_workout_events(1000000);
  perform hevy.consume_workout_events(1000000);
end;
$$;
-- The sets of workout p_n that a user can read.
create function pg_temp.sets_for(p_user text, p_n int) returns jsonb language sql as $$
  select pg_temp.as_user(p_user, format('select exercises from social.feed_items where workout_id = %L', 'dddddddd-0000-4000-8000-00000027000' || p_n))::jsonb;
$$;
create function pg_temp.jobs() returns int language sql as $$
  select count(*)::int from hevy.sync_jobs where user_id = 'aaaaaaaa-0000-4000-8000-000000000270';
$$;

-- Given a finished workout, when it is published, then a follower can read its ticked sets.
select is(pg_temp.publish(n), 1, 'workout ' || n || ' is published') from generate_series(1, 4) n;
select is(pg_temp.waiting('q_social_workout_events'), 'v2:1 v2:2 v2:3 v2:4', 'the feed gets each workout once, as v2');
select is(pg_temp.waiting('q_hevy_workout_events'), 'v1:1 v1:2 v1:3 v1:4', 'hevy-sync gets each workout once, as v1');
select ok(
  not exists (select 1 from pgmq.q_hevy_workout_events where message -> 'payload' ? 'exercises'
    and message -> 'payload' ->> 'workoutId' like 'dddddddd-0000-4000-8000-00000027000_'),
  'v1 has the shape it had'
);
select pg_temp.consume();
select is(
  pg_temp.sets_for('bbbbbbbb-0000-4000-8000-000000000270', 1),
  '[
    {"exerciseId": "eeeeeeee-0000-4000-8000-000000000270", "name": "Test Press", "type": "weight_reps", "sets": [
      {"kind": "warmup", "weightKg": 60, "reps": 10, "durationS": null, "distanceM": null},
      {"kind": "normal", "weightKg": 102.5, "reps": 5, "durationS": null, "distanceM": null}]},
    {"exerciseId": "eeeeeeee-0000-4000-8000-000000000271", "name": "Test Run", "type": "distance_duration", "sets": [
      {"kind": "failure", "weightKg": null, "reps": null, "durationS": 1500, "distanceM": 5000}]}
  ]'::jsonb,
  'in order, with warm-ups, and without unticked sets, body weight and notes on exercises'
);
select is(
  (select summary -> 'exercises' -> 0 -> 'sets' from social.feed_items where workout_id = 'dddddddd-0000-4000-8000-000000270001'),
  '1'::jsonb, 'the summary that older versions of the app read has the number of sets, as before'
);

-- The same access as the feed.
select is(pg_temp.sets_for('cccccccc-0000-4000-8000-000000000270', 1), null, 'someone who does not follow cannot read the sets');
select is(pg_temp.sets_for('bbbbbbbb-0000-4000-8000-000000000270', 2), null, 'nor can a follower when the workout is private');
select isnt(pg_temp.sets_for('aaaaaaaa-0000-4000-8000-000000000270', 2), null, 'the owner can');

-- A changed warm-up is shown, so the feed gets it. hevy-sync never got an event for that.
select is(pg_temp.publish(1), 0, 'an unchanged workout is not published again');
update workouts.sets set reps = 8 where id = 'dddddddd-0000-4000-8000-000000270111';
select is(pg_temp.publish(1), 1, 'a changed warm-up is published');
select is(
  pg_temp.waiting('q_social_workout_events') || ' / ' || pg_temp.waiting('q_hevy_workout_events'), 'v2:1 / none',
  'to the feed only'
);
select pg_temp.consume();
select is(pg_temp.sets_for('bbbbbbbb-0000-4000-8000-000000000270', 1) #>> '{0,sets,0,reps}', '8', 'the follower sees the new warm-up');
update workouts.exercises set name = 'Renamed' where id = 'eeeeeeee-0000-4000-8000-000000000270';
select is(pg_temp.publish(1), 0, 'a new name on an exercise is not a changed workout');

-- Given workouts published before v2, when the migration runs, then they get their sets without being
-- edited, without new Hevy jobs, and without private or deleted ones showing up.
update workouts.workouts set completed_published_sets = null,
  completed_published_content = case when id = 'dddddddd-0000-4000-8000-000000270001' then null else completed_published_content end -- before #12
where user_id = 'aaaaaaaa-0000-4000-8000-000000000270';
update social.feed_items set exercises = null where user_id = 'aaaaaaaa-0000-4000-8000-000000000270';
update workouts.sets set reps = 6 where id = 'dddddddd-0000-4000-8000-000000270116';
insert into hevy.links (user_id, vault_secret_id, enabled) values
  ('aaaaaaaa-0000-4000-8000-000000000270', '00000000-0000-4000-8000-000000027001', true);
select ok(workouts.publish_missing_sets() >= 3, 'the published workouts are sent once more');
select is(
  pg_temp.waiting('q_social_workout_events') || ' / ' || pg_temp.waiting('q_hevy_workout_events'), 'v2:1 v2:2 v2:3 / none',
  'to the feed only, and not the one with a change the app has not published'
);
delete from workouts.workouts where id = 'dddddddd-0000-4000-8000-000000270003';
select pg_temp.consume();
select is(jsonb_array_length(pg_temp.sets_for('bbbbbbbb-0000-4000-8000-000000000270', 1)), 2, 'a follower can now read the sets');
select is(
  pg_temp.as_user('bbbbbbbb-0000-4000-8000-000000000270', $$ select string_agg(right(workout_id::text, 1), ',' order by workout_id)
    from social.feed_items where user_id = 'aaaaaaaa-0000-4000-8000-000000000270' $$),
  '1,4', 'and sees neither the private workout nor the deleted one'
);
select pgmq.send('social_workout_events', jsonb_build_object(
  'eventId', '00000000-0000-4000-8000-000000027001', 'name', 'workout.completed.v1', 'occurredAt', '2026-12-10T18:00:00Z',
  'payload', jsonb_build_object('workoutId', 'dddddddd-0000-4000-8000-000000270001', 'userId', 'aaaaaaaa-0000-4000-8000-000000000270',
    'startedAt', '2026-12-10T17:00:00Z', 'endedAt', '2026-12-10T18:00:00Z', 'visibility', 'followers', 'summary', '{}'::jsonb)));
select social.consume_workout_events(1000000);
select is(jsonb_array_length(pg_temp.sets_for('bbbbbbbb-0000-4000-8000-000000000270', 1)), 2, 'an older v1 that comes late does not remove the sets');
select is(pg_temp.jobs(), 0, 'there is no new Hevy job, also when sync was turned on later');
select is(workouts.publish_missing_sets(), 0, 'a second run sends nothing');
select is(pg_temp.publish(4), 1, 'the app''s own call sends the one that was left out');

-- Access.
select pg_temp.as_user('aaaaaaaa-0000-4000-8000-000000000270',
  $$ update workouts.workouts set completed_published_sets = 'forged' where id = 'dddddddd-0000-4000-8000-000000270001' returning 1 $$);
select isnt(
  (select completed_published_sets from workouts.workouts where id = 'dddddddd-0000-4000-8000-000000270001'),
  'forged', 'the app cannot write the fingerprint'
);
select ok(
  not exists (
    select 1 from unnest(array['authenticated', 'anon']) r,
      unnest(array['completed_exercises(uuid)', 'completed_sets_content(jsonb)', 'completed_payload(workouts.workouts)',
        'publish_missing_sets()', 'publish_workout_completed(uuid)']) f
    where has_function_privilege(r, 'workouts.' || f, 'execute')
  ),
  'the inner functions are not open to app users'
);

select * from finish();
rollback;
