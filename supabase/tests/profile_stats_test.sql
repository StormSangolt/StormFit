begin;
select plan(15);

-- #271: the numbers on a profile follow the same access as the feed.
-- Also runs against the cloud database, so only this test's own rows are looked at.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000271', 'ola271@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000271', 'follower271@example.com'),
  ('cccccccc-0000-4000-8000-000000000271', 'waiting271@example.com'),
  ('dddddddd-0000-4000-8000-000000000271', 'stranger271@example.com');
insert into social.follows (follower_id, followee_id) values
  ('bbbbbbbb-0000-4000-8000-000000000271', 'aaaaaaaa-0000-4000-8000-000000000271');
-- Private from here on: the next one only gets a request.
update social.profiles set is_private = true where id = 'aaaaaaaa-0000-4000-8000-000000000271';
insert into social.follows (follower_id, followee_id) values
  ('cccccccc-0000-4000-8000-000000000271', 'aaaaaaaa-0000-4000-8000-000000000271');

create function pg_temp.exercise(p_id text, p_name text, p_type text, p_working int, p_sets jsonb) returns jsonb language sql as $$
  select jsonb_build_object('exerciseId', p_id, 'name', p_name, 'type', p_type, 'working', p_working, 'sets', p_sets);
$$;
create function pg_temp.kg(p_weight numeric, p_reps int, p_kind text default 'normal') returns jsonb language sql as $$
  select jsonb_build_object('kind', p_kind, 'weightKg', p_weight, 'reps', p_reps, 'durationS', null, 'distanceM', null);
$$;
-- A row as the consumer writes it. Without p_sets it is from before v2.
create function pg_temp.feed_row(p_n int, p_ended timestamptz, p_visibility text, p_volume numeric, p_exercises jsonb, p_sets boolean default true)
returns void language sql as $$
  insert into social.feed_items (workout_id, user_id, started_at, ended_at, visibility, summary, exercises)
  select ('eeeeeeee-0000-4000-8000-00000027100' || p_n)::uuid, 'aaaaaaaa-0000-4000-8000-000000000271', p_ended - interval '1 hour', p_ended, p_visibility,
    jsonb_build_object('totalSets', 1, 'totalVolumeKg', p_volume, 'exercises',
      (select jsonb_agg(jsonb_build_object('exerciseId', e -> 'exerciseId', 'name', e -> 'name', 'sets', e -> 'working')) from jsonb_array_elements(p_exercises) e)),
    case when p_sets then (select jsonb_agg(e - 'working') from jsonb_array_elements(p_exercises) e) end;
$$;

-- Weeks start 7 and 14 December. Workout 1 is before both, and 2 ends exactly when the second week starts.
select pg_temp.feed_row(1, '2026-11-01T18:00:00Z', 'followers', 1000, jsonb_build_array(
  pg_temp.exercise('press', 'Old name', 'weight_reps', 2, jsonb_build_array(pg_temp.kg(100, 5), pg_temp.kg(100, 3))),
  pg_temp.exercise('pull', 'Pull Up', 'bodyweight_weighted', 1, jsonb_build_array(pg_temp.kg(0, 12)))));
select pg_temp.feed_row(2, '2026-12-14T00:00:00Z', 'followers', 200.5, jsonb_build_array(
  pg_temp.exercise('press', 'Bench Press', 'weight_reps', 1, jsonb_build_array(pg_temp.kg(40, 15, 'warmup'), pg_temp.kg(90, 8))),
  -- The same exercise twice is still one workout.
  pg_temp.exercise('press', 'Bench Press', 'weight_reps', 1, jsonb_build_array(pg_temp.kg(100, 4))),
  pg_temp.exercise('pull', 'Pull Up', 'bodyweight_weighted', 1, jsonb_build_array(pg_temp.kg(20, 5))),
  pg_temp.exercise('dip', 'Assisted Dip', 'bodyweight_assisted', 1, jsonb_build_array(pg_temp.kg(30, 10))),
  pg_temp.exercise('stairs', 'Stairs', 'floors_duration', 1, jsonb_build_array(pg_temp.kg(null, 40))),
  pg_temp.exercise('warm', 'Only Warmup', 'weight_reps', 0, jsonb_build_array(pg_temp.kg(20, 10, 'warmup')))));
select pg_temp.feed_row(3, '2026-12-13T23:59:59Z', 'public', 50, jsonb_build_array(
  pg_temp.exercise('press', 'Bench Press', 'weight_reps', 1, jsonb_build_array(pg_temp.kg(999, 99)))), false);
-- Better in every way, but private.
select pg_temp.feed_row(4, '2026-12-15T18:00:00Z', 'private', 9000, jsonb_build_array(
  pg_temp.exercise('press', 'Secret', 'weight_reps', 1, jsonb_build_array(pg_temp.kg(200, 50)))));
-- The columns allow an empty row.
insert into social.feed_items (workout_id, user_id, started_at, ended_at, visibility, exercises) values
  ('eeeeeeee-0000-4000-8000-000000271005', 'aaaaaaaa-0000-4000-8000-000000000271', '2026-12-16T17:00:00Z', '2026-12-16T18:00:00Z', 'followers', 'null');

-- Ola's numbers, as the app asks for them when p_user is signed in.
create function pg_temp.stats(p_user text) returns jsonb language plpgsql as $$
declare
  v_answer jsonb;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_answer := social.profile_stats('aaaaaaaa-0000-4000-8000-000000000271', '2026-12-01T00:00:00Z',
    array['2026-12-07T00:00:00Z', '2026-12-14T00:00:00Z']::timestamptz[]);
  reset role;
  return v_answer;
end;
$$;
create function pg_temp.exercise_stats(p_id text) returns jsonb language sql as $$
  select e from jsonb_array_elements(pg_temp.stats('bbbbbbbb-0000-4000-8000-000000000271') -> 'exercises') e where e ->> 'exerciseId' = p_id;
$$;

-- Given I follow ola, then I get the numbers, without the private workout.
select is(pg_temp.stats('bbbbbbbb-0000-4000-8000-000000000271') -> 'workouts', '4', 'every workout I may see counts');
select is(pg_temp.stats('bbbbbbbb-0000-4000-8000-000000000271') -> 'volumeKg', '250.5', 'the volume is from the last period only');
select is(pg_temp.stats('bbbbbbbb-0000-4000-8000-000000000271') -> 'weeks', '[1, 2]', 'workouts per week, and a week starts at the time given');
select is(
  (select jsonb_agg(e ->> 'exerciseId') from jsonb_array_elements(pg_temp.stats('bbbbbbbb-0000-4000-8000-000000000271') -> 'exercises') e),
  '["press", "pull", "dip", "stairs"]', 'the most trained exercise is first, and one with only warm-ups is not trained'
);
select is(
  pg_temp.exercise_stats('press'),
  '{"exerciseId": "press", "name": "Bench Press", "workouts": 3, "heaviest": {"weightKg": 100, "reps": 5}, "mostReps": {"weightKg": 40, "reps": 15}}',
  'heaviest weight and most reps, with the newest name'
);
select is(
  pg_temp.exercise_stats('pull') - 'name' - 'workouts',
  '{"exerciseId": "pull", "heaviest": {"weightKg": 20, "reps": 5}, "mostReps": {"weightKg": null, "reps": 12}}',
  'a bodyweight exercise has only what was logged: extra weight and reps'
);
select is(pg_temp.exercise_stats('dip') -> 'heaviest', 'null', 'help on an assisted exercise is not a weight record');
select is(pg_temp.exercise_stats('dip') -> 'mostReps', 'null', 'nor are its reps a record');
select is(pg_temp.exercise_stats('stairs') -> 'mostReps', 'null', 'floors are not reps');

-- Access.
select is(
  pg_temp.stats('dddddddd-0000-4000-8000-000000000271'),
  '{"workouts": 0, "volumeKg": 0, "weeks": [0, 0], "exercises": []}', 'someone who does not follow gets nothing'
);
select is(pg_temp.stats('cccccccc-0000-4000-8000-000000000271') -> 'workouts', '0', 'nor does someone whose request is waiting');
update social.follows set status = 'accepted' where follower_id = 'cccccccc-0000-4000-8000-000000000271';
select is(pg_temp.stats('cccccccc-0000-4000-8000-000000000271') -> 'workouts', '4', 'after ola accepts, they do');
select is(pg_temp.stats('aaaaaaaa-0000-4000-8000-000000000271') -> 'workouts', '4', 'the private workout is not in the numbers for ola either');
select ok(not (select prosecdef from pg_proc where oid = 'social.profile_stats(uuid,timestamptz,timestamptz[])'::regprocedure), 'it runs as the caller');
select ok(not has_function_privilege('anon', 'social.profile_stats(uuid,timestamptz,timestamptz[])', 'execute'), 'only for signed-in users');

select * from finish();
rollback;
