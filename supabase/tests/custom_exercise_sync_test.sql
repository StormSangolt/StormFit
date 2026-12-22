begin;
select plan(4);

-- #26: own exercises sync from the phone, with the server's change time, and stay private.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'own-exercise@example.com'),
  ('00000000-0000-0000-0000-0000000000f2', 'other-exercise@example.com');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000f1", "role": "authenticated"}';

-- The shape the app's outbox sends, with a phone whose clock is years behind.
insert into workouts.exercises
  (id, owner_id, is_custom, hevy_template_id, name, type, primary_muscles, secondary_muscles,
   equipment, image_urls, default_rest_sec, updated_at, server_updated_at)
values
  ('00000000-0000-4000-8000-0000000000f3', '00000000-0000-0000-0000-0000000000f1', true, null,
   'Belt Squat', 'weight_reps', '{quadriceps}', '{}', 'machine', '{}', 90,
   '2001-01-01T18:00:00Z', '2001-01-01T18:00:00Z');

select is(
  (select server_updated_at from workouts.exercises where id = '00000000-0000-4000-8000-0000000000f3'),
  now(),
  'a new custom exercise gets the server time'
);

update workouts.exercises set name = 'Belt Squat 2', server_updated_at = '2001-01-01T18:00:00Z'
  where id = '00000000-0000-4000-8000-0000000000f3';
select is(
  (select server_updated_at from workouts.exercises where id = '00000000-0000-4000-8000-0000000000f3'),
  now(),
  'an updated custom exercise gets the server time'
);

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000f2", "role": "authenticated"}';
select is(
  (select count(*)::int from workouts.exercises where id = '00000000-0000-4000-8000-0000000000f3'),
  0,
  'another user cannot read it'
);
select throws_ok(
  $$insert into workouts.exercises (id, owner_id, is_custom, name, type)
    values ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-0000-0000-0000000000f1', true, 'Theirs', 'weight_reps')$$,
  '42501',
  null,
  'nobody can create an exercise for another user'
);

select * from finish();
rollback;
