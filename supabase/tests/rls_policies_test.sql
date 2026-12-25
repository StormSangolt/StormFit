-- What the policies let another signed-in user, and a signed-out one, do with someone's rows.
-- An update or delete that RLS hides the row from is not an error: it changes no rows.
begin;
select plan(37);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'rls-owner@example.com'),
  ('00000000-0000-0000-0000-0000000000c2', 'rls-other@example.com');

insert into workouts.exercises (id, name, type, is_custom, owner_id) values
  ('00000000-0000-4000-8000-00000000c001', 'RLS library', 'weight_reps', false, null),
  ('00000000-0000-4000-8000-00000000c002', 'RLS custom', 'weight_reps', true, '00000000-0000-0000-0000-0000000000c1');
insert into workouts.exercise_translations (exercise_id, locale, name) values
  ('00000000-0000-4000-8000-00000000c001', 'nb', 'Bibliotek'),
  ('00000000-0000-4000-8000-00000000c002', 'nb', 'Egen');
insert into workouts.routines (id, owner_id, name, is_template) values
  ('00000000-0000-4000-8000-00000000c010', '00000000-0000-0000-0000-0000000000c1', 'RLS own', false),
  ('00000000-0000-4000-8000-00000000c011', null, 'RLS template', true);
insert into workouts.routine_exercises (id, routine_id, exercise_id, position, target_sets) values
  ('00000000-0000-4000-8000-00000000c012', '00000000-0000-4000-8000-00000000c010', '00000000-0000-4000-8000-00000000c001', 0, 3),
  ('00000000-0000-4000-8000-00000000c013', '00000000-0000-4000-8000-00000000c011', '00000000-0000-4000-8000-00000000c001', 0, 3);
insert into workouts.workouts (id, user_id, started_at) values
  ('00000000-0000-4000-8000-00000000c020', '00000000-0000-0000-0000-0000000000c1', '2026-12-10T17:00:00Z');
insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
  ('00000000-0000-4000-8000-00000000c021', '00000000-0000-4000-8000-00000000c020', '00000000-0000-4000-8000-00000000c001', 0);
insert into workouts.sets (id, workout_exercise_id, position) values
  ('00000000-0000-4000-8000-00000000c022', '00000000-0000-4000-8000-00000000c021', 0);
insert into social.feed_items (workout_id, user_id, started_at, ended_at, visibility) values
  ('00000000-0000-4000-8000-00000000c030', '00000000-0000-0000-0000-0000000000c1', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'followers'),
  ('00000000-0000-4000-8000-00000000c031', '00000000-0000-0000-0000-0000000000c1', '2026-12-11T17:00:00Z', '2026-12-11T18:00:00Z', 'private');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000c2", "role": "authenticated"}';

-- Exercises and translations.
select results_eq(
  $$ select name from workouts.exercises where name like 'RLS %' $$, $$ values ('RLS library') $$,
  'exercises: another user sees the library, not a custom exercise'
);
select throws_ok(
  $$ insert into workouts.exercises (name, type, is_custom, owner_id)
     values ('Forged', 'weight_reps', true, '00000000-0000-0000-0000-0000000000c1') $$,
  '42501', null, 'exercises: nobody can create one for someone else'
);
select throws_ok(
  $$ insert into workouts.exercises (name, type) values ('Forged', 'weight_reps') $$,
  '42501', null, 'exercises: nobody can add to the library'
);
select is_empty(
  $$ update workouts.exercises set name = 'Changed' where id in
     ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000c002') returning 1 $$,
  'exercises: neither the library nor another user''s can be changed'
);
select is_empty(
  $$ delete from workouts.exercises where id in
     ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000c002') returning 1 $$,
  'exercises: neither the library nor another user''s can be deleted'
);
select results_eq(
  $$ select name from workouts.exercise_translations where exercise_id in
     ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000c002') $$,
  $$ values ('Bibliotek') $$,
  'exercise_translations: only those of visible exercises'
);
select throws_ok(
  $$ insert into workouts.exercise_translations (exercise_id, locale, name)
     values ('00000000-0000-4000-8000-00000000c001', 'en', 'Forged') $$,
  '42501', null, 'exercise_translations: the app cannot write them'
);

-- Routines and their exercises.
select results_eq(
  $$ select name from workouts.routines where name like 'RLS %' $$, $$ values ('RLS template') $$,
  'routines: another user sees templates, not own routines'
);
select throws_ok(
  $$ insert into workouts.routines (owner_id, name) values ('00000000-0000-0000-0000-0000000000c1', 'Forged') $$,
  '42501', null, 'routines: nobody can create one for someone else'
);
select is_empty(
  $$ update workouts.routines set name = 'Changed' where id in
     ('00000000-0000-4000-8000-00000000c010', '00000000-0000-4000-8000-00000000c011') returning 1 $$,
  'routines: neither another user''s nor a template can be changed'
);
select is_empty(
  $$ delete from workouts.routines where id in
     ('00000000-0000-4000-8000-00000000c010', '00000000-0000-4000-8000-00000000c011') returning 1 $$,
  'routines: neither another user''s nor a template can be deleted'
);
select results_eq(
  $$ select id::text from workouts.routine_exercises where id in
     ('00000000-0000-4000-8000-00000000c012', '00000000-0000-4000-8000-00000000c013') $$,
  $$ values ('00000000-0000-4000-8000-00000000c013') $$,
  'routine_exercises: only those of visible routines'
);
select throws_ok(
  $$ insert into workouts.routine_exercises (routine_id, exercise_id, position, target_sets)
     values ('00000000-0000-4000-8000-00000000c010', '00000000-0000-4000-8000-00000000c001', 1, 3) $$,
  '42501', null, 'routine_exercises: nobody can add to another user''s routine'
);
select is_empty(
  $$ update workouts.routine_exercises set target_sets = 9 where id in
     ('00000000-0000-4000-8000-00000000c012', '00000000-0000-4000-8000-00000000c013') returning 1 $$,
  'routine_exercises: neither another user''s nor a template''s can be changed'
);
select is_empty(
  $$ delete from workouts.routine_exercises where id in
     ('00000000-0000-4000-8000-00000000c012', '00000000-0000-4000-8000-00000000c013') returning 1 $$,
  'routine_exercises: neither another user''s nor a template''s can be deleted'
);

-- Workouts, their exercises and sets.
select is_empty($$ select 1 from workouts.workouts $$, 'workouts: another user sees none');
select throws_ok(
  $$ insert into workouts.workouts (user_id, started_at) values ('00000000-0000-0000-0000-0000000000c1', '2026-12-10T17:00:00Z') $$,
  '42501', null, 'workouts: nobody can create one for someone else'
);
select is_empty(
  $$ update workouts.workouts set notes = 'Changed' where id = '00000000-0000-4000-8000-00000000c020' returning 1 $$,
  'workouts: another user cannot change it'
);
select is_empty(
  $$ delete from workouts.workouts where id = '00000000-0000-4000-8000-00000000c020' returning 1 $$,
  'workouts: another user cannot delete it'
);
select is_empty($$ select 1 from workouts.workout_exercises $$, 'workout_exercises: another user sees none');
select throws_ok(
  $$ insert into workouts.workout_exercises (workout_id, exercise_id, position)
     values ('00000000-0000-4000-8000-00000000c020', '00000000-0000-4000-8000-00000000c001', 1) $$,
  '42501', null, 'workout_exercises: nobody can add to another user''s workout'
);
select is_empty(
  $$ update workouts.workout_exercises set position = 9 where id = '00000000-0000-4000-8000-00000000c021' returning 1 $$,
  'workout_exercises: another user cannot change it'
);
select is_empty(
  $$ delete from workouts.workout_exercises where id = '00000000-0000-4000-8000-00000000c021' returning 1 $$,
  'workout_exercises: another user cannot delete it'
);
select is_empty($$ select 1 from workouts.sets $$, 'sets: another user sees none');
select throws_ok(
  $$ insert into workouts.sets (workout_exercise_id, position) values ('00000000-0000-4000-8000-00000000c021', 1) $$,
  '42501', null, 'sets: nobody can add to another user''s workout'
);
select is_empty(
  $$ update workouts.sets set position = 9 where id = '00000000-0000-4000-8000-00000000c022' returning 1 $$,
  'sets: another user cannot change it'
);
select is_empty(
  $$ delete from workouts.sets where id = '00000000-0000-4000-8000-00000000c022' returning 1 $$,
  'sets: another user cannot delete it'
);

-- Profiles and the feed.
select is_empty(
  $$ update social.profiles set is_private = true where id = '00000000-0000-0000-0000-0000000000c1' returning 1 $$,
  'profiles: another user cannot change it'
);
select is_empty(
  $$ select 1 from social.feed_items where user_id = '00000000-0000-0000-0000-0000000000c1' $$,
  'feed_items: a user who does not follow sees none'
);
insert into social.follows (follower_id, followee_id)
  values ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c1');
select results_eq(
  $$ select workout_id::text from social.feed_items where user_id = '00000000-0000-0000-0000-0000000000c1' $$,
  $$ values ('00000000-0000-4000-8000-00000000c030') $$,
  'feed_items: a follower sees the shared workout, not the private one'
);
select throws_ok(
  $$ insert into social.feed_items (workout_id, user_id, started_at, ended_at, visibility)
     values ('00000000-0000-4000-8000-00000000c032', '00000000-0000-0000-0000-0000000000c2', now(), now(), 'public') $$,
  '42501', null, 'feed_items: the app cannot write them'
);

-- Signed out.
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$ select 1 from workouts.exercises $$, '42501', null, 'signed out: no access to workouts');
select throws_ok($$ select 1 from social.profiles $$, '42501', null, 'signed out: no access to profiles');
select throws_ok($$ select 1 from social.feed_items $$, '42501', null, 'signed out: no access to the feed');
select throws_ok($$ select 1 from social.follows $$, '42501', null, 'signed out: no access to follows');
reset role;
select is_empty(
  $$ select c.oid::regclass::text from pg_class c
     where c.relnamespace in ('workouts'::regnamespace, 'social'::regnamespace) and c.relkind in ('r', 'v', 'm', 'p')
       and (has_table_privilege('anon', c.oid, 'select, insert, update, delete')
         or has_any_column_privilege('anon', c.oid, 'select, insert, update')) $$,
  'signed out: no grant on any table in workouts or social'
);

-- Server only.
select ok(
  not has_table_privilege('authenticated', 'social.processed_events', 'select, insert, update, delete'),
  'processed_events: signed-in users have no access'
);

select * from finish();
rollback;
