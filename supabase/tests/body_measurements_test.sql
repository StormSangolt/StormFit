begin;
select plan(22);

-- #136: body_measurements RLS, check constraints, server_updated_at and tombstones.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000b1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000b2', 'other@example.com');

-- 1. anon has no access.
select ok(
  not has_table_privilege('anon', 'workouts.body_measurements', 'select'),
  'anon cannot select body_measurements'
);

-- 2. Owner can insert weight-only and full measurement rows; server_updated_at is stamped by server.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000b1", "role": "authenticated"}';

insert into workouts.body_measurements (id, user_id, measured_at, weight_kg, updated_at, server_updated_at) values
  ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-0000-0000-0000000000b1',
   '2026-12-01T08:00:00Z', 80.50, '2001-01-01T08:00:00Z', '2001-01-01T08:00:00Z');

insert into workouts.body_measurements (
  id, user_id, measured_at,
  weight_kg, fat_percent,
  neck_cm, shoulder_cm, chest_cm,
  left_bicep_cm, right_bicep_cm, left_forearm_cm, right_forearm_cm,
  abdomen_cm, waist_cm, hips_cm,
  left_thigh_cm, right_thigh_cm, left_calf_cm, right_calf_cm,
  updated_at
) values (
  '00000000-0000-4000-8000-0000000000b4', '00000000-0000-0000-0000-0000000000b1',
  '2026-12-10T08:00:00Z',
  78.00, 14.50,
  38.00, 120.00, 102.00,
  36.50, 36.75, 29.00, 29.25,
  84.00, 81.50, 96.00,
  58.00, 58.25, 38.00, 38.00,
  '2026-12-10T08:00:00Z'
);

select is(
  (select count(*)::int from workouts.body_measurements),
  2,
  'owner can insert and read own body measurements'
);

select is(
  (select server_updated_at from workouts.body_measurements where id = '00000000-0000-4000-8000-0000000000b3'),
  now(),
  'inserted body measurement gets server_updated_at from the server, not the phone'
);

update workouts.body_measurements
  set weight_kg = 79.80, updated_at = '2001-01-01T09:00:00Z', server_updated_at = '2001-01-01T09:00:00Z'
  where id = '00000000-0000-4000-8000-0000000000b3';

select is(
  (select server_updated_at from workouts.body_measurements where id = '00000000-0000-4000-8000-0000000000b3'),
  now(),
  'updated body measurement gets server_updated_at from the server'
);

-- 3. Check constraints reject empty or out-of-range measurements.
select throws_ok(
  $$ insert into workouts.body_measurements (id, user_id, measured_at)
     values ('00000000-0000-4000-8000-0000000000b9', '00000000-0000-0000-0000-0000000000b1', '2026-12-11T08:00:00Z') $$,
  '23514',
  null,
  'rejects a measurement row where all metrics are null'
);

select throws_ok(
  $$ insert into workouts.body_measurements (id, user_id, measured_at, weight_kg)
     values ('00000000-0000-4000-8000-0000000000ba', '00000000-0000-0000-0000-0000000000b1', '2026-12-11T08:00:00Z', 0) $$,
  '23514',
  null,
  'rejects non-positive weight_kg'
);

select throws_ok(
  $$ insert into workouts.body_measurements (id, user_id, measured_at, weight_kg)
     values ('00000000-0000-4000-8000-0000000000bb', '00000000-0000-0000-0000-0000000000b1', '2026-12-11T08:00:00Z', 501) $$,
  '23514',
  null,
  'rejects weight_kg above 500'
);

select throws_ok(
  $$ insert into workouts.body_measurements (id, user_id, measured_at, fat_percent)
     values ('00000000-0000-4000-8000-0000000000bc', '00000000-0000-0000-0000-0000000000b1', '2026-12-11T08:00:00Z', 101) $$,
  '23514',
  null,
  'rejects fat_percent above 100'
);

select throws_ok(
  $$ insert into workouts.body_measurements (id, user_id, measured_at, fat_percent)
     values ('00000000-0000-4000-8000-0000000000bd', '00000000-0000-0000-0000-0000000000b1', '2026-12-11T08:00:00Z', 0) $$,
  '23514',
  null,
  'rejects non-positive fat_percent'
);

select throws_ok(
  $$ insert into workouts.body_measurements (id, user_id, measured_at, waist_cm)
     values ('00000000-0000-4000-8000-0000000000be', '00000000-0000-0000-0000-0000000000b1', '2026-12-11T08:00:00Z', 0) $$,
  '23514',
  null,
  'rejects non-positive circumference'
);

select throws_ok(
  $$ insert into workouts.body_measurements (id, user_id, measured_at, waist_cm)
     values ('00000000-0000-4000-8000-0000000000c0', '00000000-0000-0000-0000-0000000000b1', '2026-12-11T08:00:00Z', 301) $$,
  '23514',
  null,
  'rejects circumference above 300'
);

-- 4. RLS isolation: another user cannot see, insert for, update, or delete owner's measurements.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000b2", "role": "authenticated"}';

select is_empty(
  $$ select id from workouts.body_measurements $$,
  'another user cannot read owner''s body measurements'
);

select throws_ok(
  $$ insert into workouts.body_measurements (id, user_id, measured_at, weight_kg)
     values ('00000000-0000-4000-8000-0000000000bf', '00000000-0000-0000-0000-0000000000b1', '2026-12-12T08:00:00Z', 70) $$,
  '42501',
  null,
  'another user cannot insert a body measurement for owner'
);

update workouts.body_measurements set weight_kg = 50 where id = '00000000-0000-4000-8000-0000000000b3';
delete from workouts.body_measurements where id = '00000000-0000-4000-8000-0000000000b3';

-- Switch back to owner and verify untouched.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000b1", "role": "authenticated"}';
select is(
  (select weight_kg from workouts.body_measurements where id = '00000000-0000-4000-8000-0000000000b3'),
  79.80::numeric(6, 2),
  'another user cannot update or delete owner''s body measurement'
);

-- 5. Tombstones: deleting leaves a body_measurement tombstone readable only by owner.
delete from workouts.body_measurements where id = '00000000-0000-4000-8000-0000000000b3';

select results_eq(
  $$ select entity_id::text, kind from workouts.tombstones $$,
  $$ values ('00000000-0000-4000-8000-0000000000b3', 'body_measurement') $$,
  'deleting a body measurement writes a body_measurement tombstone for the owner'
);

set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000b2", "role": "authenticated"}';
select is_empty(
  $$ select entity_id from workouts.tombstones $$,
  'another user cannot read owner''s body_measurement tombstone'
);

-- Another user inserting with the deleted id does not clear owner's tombstone.
insert into workouts.body_measurements (id, user_id, measured_at, weight_kg) values
  ('00000000-0000-4000-8000-0000000000b3', '00000000-0000-0000-0000-0000000000b2', '2026-12-01T08:00:00Z', 90.00);
reset role;

select is(
  (select user_id::text from workouts.tombstones where entity_id = '00000000-0000-4000-8000-0000000000b3'),
  '00000000-0000-0000-0000-0000000000b1',
  'another user reusing a deleted id does not clear owner''s tombstone'
);

-- Owner deletes and re-inserts a body measurement, clearing its tombstone.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000b1", "role": "authenticated"}';
delete from workouts.body_measurements where id = '00000000-0000-4000-8000-0000000000b4';
insert into workouts.body_measurements (id, user_id, measured_at, weight_kg) values
  ('00000000-0000-4000-8000-0000000000b4', '00000000-0000-0000-0000-0000000000b1', '2026-12-10T08:00:00Z', 77.50);
reset role;

select is(
  (select count(*)::int from workouts.tombstones where entity_id = '00000000-0000-4000-8000-0000000000b4'),
  0,
  'owner re-inserting a deleted body measurement clears its tombstone'
);

-- 6. Deleting an account cascades body_measurements and leaves no tombstones.
select lives_ok(
  $$ delete from auth.users where id = '00000000-0000-0000-0000-0000000000b1' $$,
  'deleting an account with body measurements succeeds'
);
select is(
  (select count(*)::int from workouts.body_measurements where user_id = '00000000-0000-0000-0000-0000000000b1'),
  0,
  'deleting an account removes its body measurements'
);
select is(
  (select count(*)::int from workouts.tombstones where user_id = '00000000-0000-0000-0000-0000000000b1'),
  0,
  'deleting an account leaves no body_measurement tombstones'
);
select is(
  (select count(*)::int from workouts.body_measurements where user_id = '00000000-0000-0000-0000-0000000000b2'),
  1,
  'other users'' body measurements are untouched'
);

select * from finish();
rollback;
