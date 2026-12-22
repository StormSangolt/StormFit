begin;
select plan(10);

-- #64: removing an exercise or set leaves a tombstone, so other phones remove it too.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000e1', 'owner64@example.com'),
  ('00000000-0000-0000-0000-0000000000e2', 'other64@example.com');

insert into workouts.exercises (id, name, type) values
  ('00000000-0000-4000-8000-00000000e000', 'Test exercise 64', 'weight_reps');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000e1", "role": "authenticated"}';

insert into workouts.routines (id, owner_id, name) values
  ('00000000-0000-4000-8000-00000000e010', '00000000-0000-0000-0000-0000000000e1', 'Push');
insert into workouts.routine_exercises (id, routine_id, exercise_id, position, target_sets) values
  ('00000000-0000-4000-8000-00000000e011', '00000000-0000-4000-8000-00000000e010', '00000000-0000-4000-8000-00000000e000', 0, 3),
  ('00000000-0000-4000-8000-00000000e012', '00000000-0000-4000-8000-00000000e010', '00000000-0000-4000-8000-00000000e000', 1, 3);
insert into workouts.workouts (id, user_id, started_at, ended_at) values
  ('00000000-0000-4000-8000-00000000e020', '00000000-0000-0000-0000-0000000000e1', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z');
insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('00000000-0000-4000-8000-00000000e021', '00000000-0000-4000-8000-00000000e020', '00000000-0000-4000-8000-00000000e000', 0),
  ('00000000-0000-4000-8000-00000000e022', '00000000-0000-4000-8000-00000000e020', '00000000-0000-4000-8000-00000000e000', 1);
insert into workouts.sets (id, workout_exercise_id, position) values
  ('00000000-0000-4000-8000-00000000e031', '00000000-0000-4000-8000-00000000e021', 0),
  ('00000000-0000-4000-8000-00000000e032', '00000000-0000-4000-8000-00000000e021', 1),
  ('00000000-0000-4000-8000-00000000e033', '00000000-0000-4000-8000-00000000e022', 0);

-- 1. Each kind of child row, deleted on its own.
delete from workouts.routine_exercises where id = '00000000-0000-4000-8000-00000000e012';
select results_eq(
  $$ select entity_id::text, kind from workouts.tombstones $$,
  $$ values ('00000000-0000-4000-8000-00000000e012', 'routine_exercise') $$,
  'removing a routine exercise leaves a tombstone the owner can read'
);
delete from workouts.sets where id = '00000000-0000-4000-8000-00000000e032';
select results_eq(
  $$ select entity_id::text from workouts.tombstones where kind = 'set' $$,
  $$ values ('00000000-0000-4000-8000-00000000e032') $$,
  'removing a set leaves a tombstone'
);
delete from workouts.workout_exercises where id = '00000000-0000-4000-8000-00000000e022';
select results_eq(
  $$ select entity_id::text from workouts.tombstones where kind = 'workout_exercise' $$,
  $$ values ('00000000-0000-4000-8000-00000000e022') $$,
  'removing a workout exercise leaves a tombstone'
);
select is_empty(
  $$ select 1 from workouts.tombstones where entity_id = '00000000-0000-4000-8000-00000000e033' $$,
  'sets that go with their exercise get no tombstone of their own'
);

-- 2. Another user sees none of them.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000e2", "role": "authenticated"}';
select is_empty(
  $$ select 1 from workouts.tombstones $$,
  'another user cannot read the tombstones'
);

-- 3. Pushed again (upsert, as the app does): alive again.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000e1", "role": "authenticated"}';
insert into workouts.sets (id, workout_exercise_id, position) values
  ('00000000-0000-4000-8000-00000000e032', '00000000-0000-4000-8000-00000000e021', 1)
  on conflict (id) do update set position = excluded.position;
insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('00000000-0000-4000-8000-00000000e022', '00000000-0000-4000-8000-00000000e020', '00000000-0000-4000-8000-00000000e000', 1);
insert into workouts.routine_exercises (id, routine_id, exercise_id, position, target_sets) values
  ('00000000-0000-4000-8000-00000000e012', '00000000-0000-4000-8000-00000000e010', '00000000-0000-4000-8000-00000000e000', 1, 3);
select results_eq(
  $$ select entity_id::text from workouts.tombstones $$,
  $$ values ('00000000-0000-4000-8000-00000000e022') $$,
  'inserting a set or routine exercise again clears its tombstone; a workout exercise keeps it, so phones send its sets again'
);

-- 4. Deleting the parent writes only the parent's tombstone.
delete from workouts.workouts where id = '00000000-0000-4000-8000-00000000e020';
delete from workouts.routines where id = '00000000-0000-4000-8000-00000000e010';
select results_eq(
  $$ select kind from workouts.tombstones order by kind $$,
  $$ values ('routine'), ('workout') $$,
  'deleting a workout or routine leaves no tombstones for its exercises and sets'
);
reset role;

-- 5. Template routines have no owner.
insert into workouts.routines (id, owner_id, name, is_template) values
  ('00000000-0000-4000-8000-00000000e040', null, 'Template', true);
insert into workouts.routine_exercises (id, routine_id, exercise_id, position, target_sets) values
  ('00000000-0000-4000-8000-00000000e041', '00000000-0000-4000-8000-00000000e040', '00000000-0000-4000-8000-00000000e000', 0, 3);
delete from workouts.routine_exercises where id = '00000000-0000-4000-8000-00000000e041';
select is_empty(
  $$ select 1 from workouts.tombstones where entity_id = '00000000-0000-4000-8000-00000000e041' $$,
  'removing an exercise from a template writes no tombstone'
);

-- 6. Deleting an account with exercises and sets does not fail.
insert into workouts.workouts (id, user_id, started_at) values
  ('00000000-0000-4000-8000-00000000e050', '00000000-0000-0000-0000-0000000000e2', '2026-12-10T17:00:00Z');
insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('00000000-0000-4000-8000-00000000e051', '00000000-0000-4000-8000-00000000e050', '00000000-0000-4000-8000-00000000e000', 0);
insert into workouts.sets (id, workout_exercise_id, position) values
  ('00000000-0000-4000-8000-00000000e052', '00000000-0000-4000-8000-00000000e051', 0);
select lives_ok(
  $$ delete from auth.users where id = '00000000-0000-0000-0000-0000000000e2' $$,
  'deleting an account with exercises and sets succeeds'
);
select is_empty(
  $$ select 1 from workouts.tombstones where user_id = '00000000-0000-0000-0000-0000000000e2' $$,
  'a deleted account leaves no tombstones'
);

select * from finish();
rollback;
