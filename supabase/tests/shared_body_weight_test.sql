begin;
select plan(10);

-- #259: body weight counts in the volume others see, without showing what the user weighs.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000259', 'weighed259@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000259', 'unweighed259@example.com');
insert into workouts.exercises (id, name, type, is_custom, owner_id)
select (left(u.id::text, 8) || '-0000-4000-8000-' || lpad(e.n::text, 12, '0'))::uuid, e.name, e.type::workouts.exercise_type, true, u.id
from auth.users u
cross join (values (2591, 'Test Pull Up', 'bodyweight_weighted'), (2592, 'Test Assisted Dip', 'bodyweight_assisted'), (2593, 'Test Bench', 'weight_reps')) e (n, name, type)
where u.email in ('weighed259@example.com', 'unweighed259@example.com');

-- 83.4 kg on the day, another weight long before and one after the workout.
insert into workouts.body_measurements (id, user_id, measured_at, weight_kg) values
  ('aaaaaaaa-0000-4000-8000-000000259101', 'aaaaaaaa-0000-4000-8000-000000000259', '2026-10-01T07:00:00Z', 120),
  ('aaaaaaaa-0000-4000-8000-000000259102', 'aaaaaaaa-0000-4000-8000-000000000259', '2026-12-10T07:00:00Z', 83.4),
  ('aaaaaaaa-0000-4000-8000-000000259103', 'aaaaaaaa-0000-4000-8000-000000000259', '2026-12-11T07:00:00Z', 50);

-- Each workout has one exercise with one set of 10 reps.
create function pg_temp.volume(p_user uuid, p_exercise int, p_weight numeric) returns numeric language plpgsql as $$
declare
  v_workout uuid := gen_random_uuid();
  v_row uuid := gen_random_uuid();
begin
  insert into workouts.workouts (id, user_id, started_at, ended_at)
  values (v_workout, p_user, '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z');
  insert into workouts.workout_exercises (id, workout_id, exercise_id, position)
  values (v_row, v_workout, (left(p_user::text, 8) || '-0000-4000-8000-' || lpad(p_exercise::text, 12, '0'))::uuid, 0);
  insert into workouts.sets (id, workout_exercise_id, position, set_kind, weight_kg, reps, completed_at) values
    (gen_random_uuid(), v_row, 0, 'normal', p_weight, 10, '2026-12-10T17:10:00Z'),
    (gen_random_uuid(), v_row, 1, 'warmup', p_weight, 10, '2026-12-10T17:05:00Z');
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform workouts.publish_workouts_completed(array[v_workout]);
  return (select (message -> 'payload' -> 'summary' ->> 'totalVolumeKg')::numeric
    from pgmq.q_social_workout_events where message -> 'payload' ->> 'workoutId' = v_workout::text);
end;
$$;

create temp table pull_ups as
  select pg_temp.volume('aaaaaaaa-0000-4000-8000-000000000259', 2591, null) as kg from generate_series(1, 40);
select ok(
  (select min(kg) >= 730 and max(kg) <= 870 from pull_ups),
  '10 pull-ups at 83.4 kg give the volume of 80 kg, give or take 7 kg per rep'
);
-- All 40 within 5 kg would happen about once in a million runs.
select ok((select min(kg) < 750 or max(kg) > 850 from pull_ups), 'and it moves by more than 5 kg (#276)');
select ok((select count(distinct kg) > 10 from pull_ups), 'the number differs between workouts');

select ok(
  pg_temp.volume('aaaaaaaa-0000-4000-8000-000000000259', 2591, 20) between 930 and 1070,
  'extra weight comes on top'
);
select ok(
  pg_temp.volume('aaaaaaaa-0000-4000-8000-000000000259', 2592, 30) between 430 and 570,
  'help on assisted exercises is taken off'
);
select is(
  pg_temp.volume('aaaaaaaa-0000-4000-8000-000000000259', 2592, 200), 0.00,
  'more help than body weight is no volume, never a negative one'
);
select is(
  pg_temp.volume('aaaaaaaa-0000-4000-8000-000000000259', 2593, 100), 1000.00,
  'exercises without body weight are exact'
);
select is(
  pg_temp.volume('bbbbbbbb-0000-4000-8000-000000000259', 2591, 20)
  + pg_temp.volume('bbbbbbbb-0000-4000-8000-000000000259', 2591, null)
  + pg_temp.volume('bbbbbbbb-0000-4000-8000-000000000259', 2592, 30),
  200.00, 'without a logged body weight only the extra weight counts'
);

set local role authenticated;
select throws_ok(
  $$ select workouts.shared_body_weight_kg('aaaaaaaa-0000-4000-8000-000000000259', now()) $$,
  '42501', null, 'a user cannot ask for the body weight of someone else'
);
reset role;
select ok(
  not has_function_privilege('anon', 'workouts.shared_body_weight_kg(uuid, timestamptz)', 'execute'),
  'nor can anyone who is not signed in'
);

select * from finish();
rollback;
