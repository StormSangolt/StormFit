begin;
select plan(5);

-- #178: the server stamps every insert and update with its own time, whatever the phone sends.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'clock@example.com');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000e1", "role": "authenticated"}';

-- A phone with its clock years behind, also trying to set the server time itself.
insert into workouts.workouts (id, user_id, started_at, ended_at, visibility, updated_at, server_updated_at) values
  ('00000000-0000-4000-8000-0000000000e2', '00000000-0000-0000-0000-0000000000e1',
   '2001-01-01T17:00:00Z', '2001-01-01T18:00:00Z', 'followers', '2001-01-01T18:00:00Z', '2001-01-01T18:00:00Z');
insert into workouts.workout_exercises (id, workout_id, exercise_id, position, updated_at)
  select '00000000-0000-4000-8000-0000000000e3', '00000000-0000-4000-8000-0000000000e2', id, 0, '2001-01-01T18:00:00Z'
  from workouts.exercises where owner_id is null limit 1;
insert into workouts.sets (id, workout_exercise_id, position, weight_kg, reps, updated_at) values
  ('00000000-0000-4000-8000-0000000000e4', '00000000-0000-4000-8000-0000000000e3', 0, 80, 8, '2001-01-01T18:00:00Z');
insert into workouts.routines (id, owner_id, name, updated_at) values
  ('00000000-0000-4000-8000-0000000000e5', '00000000-0000-0000-0000-0000000000e1', 'Push', '2001-01-01T18:00:00Z');

select is(
  (select server_updated_at from workouts.workouts where id = '00000000-0000-4000-8000-0000000000e2'),
  now(),
  'an inserted workout gets the server time, not the phone''s'
);
select is(
  (select server_updated_at from workouts.sets where id = '00000000-0000-4000-8000-0000000000e4'),
  now(),
  'an inserted set gets the server time'
);
select is(
  (select server_updated_at from workouts.routines where id = '00000000-0000-4000-8000-0000000000e5'),
  now(),
  'an inserted routine gets the server time'
);

-- An upsert from the phone with a wrong clock still counts as changed now.
update workouts.sets set reps = 9, updated_at = '2001-01-01T18:00:00Z', server_updated_at = '2001-01-01T18:00:00Z'
  where id = '00000000-0000-4000-8000-0000000000e4';
select is(
  (select server_updated_at from workouts.sets where id = '00000000-0000-4000-8000-0000000000e4'),
  now(),
  'an updated set gets the server time, even if the phone sends another'
);

select is(
  (select count(*)::int from workouts.workouts where server_updated_at > now() - interval '1 minute'),
  1,
  'a pull asking for changes in the last minute finds the workout from the phone with the wrong clock'
);

select * from finish();
rollback;
