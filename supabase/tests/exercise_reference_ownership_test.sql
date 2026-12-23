begin;
select plan(13);

-- #233: a workout or routine may use shared exercises and the user's own, never another
-- user's custom exercise. Such a row would stop the other user's account from being deleted.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'exercise-owner@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'someone-else@example.com');
insert into workouts.exercises (id, owner_id, is_custom, name, type) values
  ('cccccccc-0000-4000-8000-000000000001', null, false, 'Shared Lift', 'weight_reps'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', true, 'Belt Squat', 'weight_reps');

set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-4000-8000-000000000001", "role": "authenticated"}';
insert into workouts.exercises (id, owner_id, is_custom, name, type) values
  ('bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000001', true, 'Own Lift', 'weight_reps');
insert into workouts.routines (id, owner_id, name) values
  ('bbbbbbbb-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000001', 'Legs');
insert into workouts.workouts (id, user_id, started_at) values
  ('bbbbbbbb-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-000000000001', '2026-12-10T17:00:00Z');

-- 1. Own and shared exercises, as upserts and sent twice, like the app does.
prepare push_workout as
  insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
    ('bbbbbbbb-0000-4000-8000-000000000005', 'bbbbbbbb-0000-4000-8000-000000000004', 'bbbbbbbb-0000-4000-8000-000000000002', 0),
    ('bbbbbbbb-0000-4000-8000-000000000006', 'bbbbbbbb-0000-4000-8000-000000000004', 'cccccccc-0000-4000-8000-000000000001', 1)
  on conflict (id) do update set exercise_id = excluded.exercise_id, position = excluded.position;
prepare push_routine as
  insert into workouts.routine_exercises (id, routine_id, exercise_id, position) values
    ('bbbbbbbb-0000-4000-8000-000000000007', 'bbbbbbbb-0000-4000-8000-000000000003', 'bbbbbbbb-0000-4000-8000-000000000002', 0),
    ('bbbbbbbb-0000-4000-8000-000000000008', 'bbbbbbbb-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000001', 1)
  on conflict (id) do update set exercise_id = excluded.exercise_id, position = excluded.position;
select lives_ok('push_workout', 'a workout can use own and shared exercises');
select lives_ok('push_workout', 'the same workout exercises can be sent again');
select lives_ok('push_routine', 'a routine can use own and shared exercises');
select lives_ok('push_routine', 'the same routine exercises can be sent again');

-- 2. Another user's custom exercise is refused, for new rows and when an existing row is changed.
select throws_ok(
  $$ insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
     ('bbbbbbbb-0000-4000-8000-000000000009', 'bbbbbbbb-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000002', 2) $$,
  '42501', null, 'a workout cannot use another user''s custom exercise'
);
select throws_ok(
  $$ insert into workouts.routine_exercises (id, routine_id, exercise_id, position) values
     ('bbbbbbbb-0000-4000-8000-000000000010', 'bbbbbbbb-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000002', 2) $$,
  '42501', null, 'a routine cannot use another user''s custom exercise'
);
select throws_ok(
  $$ update workouts.workout_exercises set exercise_id = 'aaaaaaaa-0000-4000-8000-000000000002'
     where id = 'bbbbbbbb-0000-4000-8000-000000000005' $$,
  '42501', null, 'a workout exercise cannot be changed to another user''s custom exercise'
);
select throws_ok(
  $$ update workouts.routine_exercises set exercise_id = 'aaaaaaaa-0000-4000-8000-000000000002'
     where id = 'bbbbbbbb-0000-4000-8000-000000000007' $$,
  '42501', null, 'a routine exercise cannot be changed to another user''s custom exercise'
);

-- 3. The old rule still holds: nobody writes into someone else's workout or routine.
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated"}';
select throws_ok(
  $$ insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
     ('aaaaaaaa-0000-4000-8000-000000000009', 'bbbbbbbb-0000-4000-8000-000000000004', 'cccccccc-0000-4000-8000-000000000001', 3) $$,
  '42501', null, 'nobody can add an exercise to another user''s workout'
);
select throws_ok(
  $$ insert into workouts.routine_exercises (id, routine_id, exercise_id, position) values
     ('aaaaaaaa-0000-4000-8000-000000000010', 'bbbbbbbb-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000001', 3) $$,
  '42501', null, 'nobody can add an exercise to another user''s routine'
);

-- 4. A row stored before this rule stays readable, and its owner can still delete it.
reset role;
insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('bbbbbbbb-0000-4000-8000-000000000011', 'bbbbbbbb-0000-4000-8000-000000000004', 'aaaaaaaa-0000-4000-8000-000000000002', 4);
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-4000-8000-000000000001", "role": "authenticated"}';
select is(
  (select count(*)::int from workouts.workout_exercises where id = 'bbbbbbbb-0000-4000-8000-000000000011'),
  1, 'an old row with another user''s exercise can still be read'
);
delete from workouts.workout_exercises where id = 'bbbbbbbb-0000-4000-8000-000000000011';
select is(
  (select count(*)::int from workouts.workout_exercises where id = 'bbbbbbbb-0000-4000-8000-000000000011'),
  0, 'an old row with another user''s exercise can be deleted by its owner'
);

-- 5. So the exercise's owner can delete their account.
reset role;
select lives_ok(
  $$ delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
     set constraints all immediate $$,
  'the owner of the exercise can delete their account'
);

select * from finish();
rollback;
