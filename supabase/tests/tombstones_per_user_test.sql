-- Each user's tombstones are their own: another user's rows never change them.
begin;
select plan(4);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'tomb-a@example.com'),
  ('00000000-0000-0000-0000-0000000000d2', 'tomb-b@example.com');
insert into workouts.exercises (id, name, type) values
  ('00000000-0000-4000-8000-00000000d000', 'Tombstone exercise', 'weight_reps');

-- A deletes a workout and a set.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000d1", "role": "authenticated"}';
insert into workouts.workouts (id, user_id, started_at) values
  ('00000000-0000-4000-8000-00000000d010', '00000000-0000-0000-0000-0000000000d1', '2026-12-10T17:00:00Z'),
  ('00000000-0000-4000-8000-00000000d011', '00000000-0000-0000-0000-0000000000d1', '2026-12-11T17:00:00Z');
insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('00000000-0000-4000-8000-00000000d020', '00000000-0000-4000-8000-00000000d011', '00000000-0000-4000-8000-00000000d000', 0);
insert into workouts.sets (id, workout_exercise_id, position) values
  ('00000000-0000-4000-8000-00000000d030', '00000000-0000-4000-8000-00000000d020', 0),
  ('00000000-0000-4000-8000-00000000d031', '00000000-0000-4000-8000-00000000d020', 1);
delete from workouts.workouts where id = '00000000-0000-4000-8000-00000000d010';
delete from workouts.sets where id in ('00000000-0000-4000-8000-00000000d030', '00000000-0000-4000-8000-00000000d031');

-- B creates and deletes rows with the same ids: the workout and one set directly, the other set with its workout.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000d2", "role": "authenticated"}';
insert into workouts.workouts (id, user_id, started_at) values
  ('00000000-0000-4000-8000-00000000d010', '00000000-0000-0000-0000-0000000000d2', '2026-12-10T17:00:00Z');
insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('00000000-0000-4000-8000-00000000d021', '00000000-0000-4000-8000-00000000d010', '00000000-0000-4000-8000-00000000d000', 0);
insert into workouts.sets (id, workout_exercise_id, position) values
  ('00000000-0000-4000-8000-00000000d030', '00000000-0000-4000-8000-00000000d021', 0),
  ('00000000-0000-4000-8000-00000000d031', '00000000-0000-4000-8000-00000000d021', 1);
delete from workouts.sets where id = '00000000-0000-4000-8000-00000000d030';
delete from workouts.workouts where id = '00000000-0000-4000-8000-00000000d010';

select results_eq(
  $$ select entity_id::text, kind from workouts.tombstones order by entity_id $$,
  $$ values ('00000000-0000-4000-8000-00000000d010', 'workout'), ('00000000-0000-4000-8000-00000000d030', 'set') $$,
  'the second user gets tombstones for their own rows'
);

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000d1", "role": "authenticated"}';
select isnt_empty(
  $$ select 1 from workouts.tombstones where entity_id = '00000000-0000-4000-8000-00000000d010' $$,
  'the first user keeps the tombstone of the workout'
);
select isnt_empty(
  $$ select 1 from workouts.tombstones where entity_id = '00000000-0000-4000-8000-00000000d030' $$,
  'the first user keeps the tombstone of a set the other user deleted'
);
select isnt_empty(
  $$ select 1 from workouts.tombstones where entity_id = '00000000-0000-4000-8000-00000000d031' $$,
  'the first user keeps the tombstone of a set that went with the other user''s workout'
);

select * from finish();
rollback;
