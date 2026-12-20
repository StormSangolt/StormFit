begin;
select plan(11);

-- #173: deleting a workout or routine leaves a tombstone only its owner can read.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000f1', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000f2', 'other@example.com');

insert into workouts.workouts (id, user_id, started_at, ended_at, visibility) values
  ('00000000-0000-4000-8000-0000000000f3', '00000000-0000-0000-0000-0000000000f1', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'followers'),
  ('00000000-0000-4000-8000-0000000000f4', '00000000-0000-0000-0000-0000000000f2', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'followers');

insert into workouts.routines (id, owner_id, name) values
  ('00000000-0000-4000-8000-0000000000f5', '00000000-0000-0000-0000-0000000000f1', 'Push A');

-- 1. Owner deletes a finished workout and a routine.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000f1", "role": "authenticated"}';
delete from workouts.workouts where id = '00000000-0000-4000-8000-0000000000f3';
delete from workouts.routines where id = '00000000-0000-4000-8000-0000000000f5';

select results_eq(
  $$ select entity_id::text, kind from workouts.tombstones order by kind $$,
  $$ values ('00000000-0000-4000-8000-0000000000f5', 'routine'), ('00000000-0000-4000-8000-0000000000f3', 'workout') $$,
  'deleting a finished workout and a routine leaves tombstones the owner can read'
);

select throws_ok(
  $$ insert into workouts.tombstones (entity_id, kind, user_id)
     values ('00000000-0000-4000-8000-0000000000f9', 'workout', '00000000-0000-0000-0000-0000000000f1') $$,
  '42501',
  null,
  'the owner cannot write tombstones directly'
);
select throws_ok(
  $$ delete from workouts.tombstones $$,
  '42501',
  null,
  'the owner cannot delete tombstones directly'
);

-- 2. Another user sees none of them.
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000f2", "role": "authenticated"}';
select is_empty(
  $$ select entity_id from workouts.tombstones $$,
  'another user cannot read the owner''s tombstones'
);
reset role;

select is(
  (select user_id::text from workouts.tombstones where entity_id = '00000000-0000-4000-8000-0000000000f3'),
  '00000000-0000-0000-0000-0000000000f1',
  'tombstone carries the owner id'
);

-- 3. Another user inserting a row with the deleted id does not clear the owner's tombstone.
--    (Primary key conflicts are impossible here: the row is gone, so the insert succeeds.)
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000f2", "role": "authenticated"}';
insert into workouts.routines (id, owner_id, name) values
  ('00000000-0000-4000-8000-0000000000f5', '00000000-0000-0000-0000-0000000000f2', 'Copycat');
reset role;

select is(
  (select user_id::text from workouts.tombstones where entity_id = '00000000-0000-4000-8000-0000000000f5'),
  '00000000-0000-0000-0000-0000000000f1',
  'another user re-using a deleted id does not clear the owner''s tombstone'
);

-- 4. The same workout pushed again (another phone had pending edits) clears its tombstone.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000f1", "role": "authenticated"}';
insert into workouts.workouts (id, user_id, started_at, ended_at, visibility) values
  ('00000000-0000-4000-8000-0000000000f3', '00000000-0000-0000-0000-0000000000f1', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'followers');
reset role;

select is(
  (select count(*)::int from workouts.tombstones where entity_id = '00000000-0000-4000-8000-0000000000f3'),
  0,
  're-inserting a deleted workout removes its tombstone'
);

-- 5. Deleting a template (no owner) writes no tombstone.
insert into workouts.routines (id, owner_id, name, is_template) values
  ('00000000-0000-4000-8000-0000000000f6', null, 'Template', true);
delete from workouts.routines where id = '00000000-0000-4000-8000-0000000000f6';
select is(
  (select count(*)::int from workouts.tombstones where entity_id = '00000000-0000-4000-8000-0000000000f6'),
  0,
  'deleting a template routine writes no tombstone'
);

-- 6. Deleting an account removes its data and tombstones, and does not fail.
select lives_ok(
  $$ delete from auth.users where id = '00000000-0000-0000-0000-0000000000f1' $$,
  'deleting an account with workouts and tombstones succeeds'
);
select is(
  (select count(*)::int from workouts.tombstones where user_id = '00000000-0000-0000-0000-0000000000f1'),
  0,
  'a deleted account leaves no tombstones'
);
select is(
  (select count(*)::int from workouts.workouts where user_id = '00000000-0000-0000-0000-0000000000f2'),
  1,
  'other users'' workouts are untouched'
);

select * from finish();
rollback;
