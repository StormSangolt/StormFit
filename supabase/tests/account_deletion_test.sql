begin;
select plan(9);

-- Deleting an account must work when the user's own exercises are in use, and take
-- everything the user owns with it. Every id that belongs to the deleted user starts with
-- aaaaaaaa, so one search through all tables shows whether anything is left.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'leaving@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'staying@example.com');

insert into workouts.exercises (id, name, type) values
  ('cccccccc-0000-4000-8000-000000000001', 'Shared Lift', 'weight_reps');

-- The same data for both users: a custom and a shared exercise in a workout and a routine.
create function pg_temp.seed(p text) returns void language plpgsql as $$
declare
  uid uuid := (p || '-0000-4000-8000-000000000001')::uuid;
  shared constant uuid := 'cccccccc-0000-4000-8000-000000000001';
begin
  insert into workouts.exercises (id, owner_id, is_custom, name, type) values
    ((p || '-0000-4000-8000-000000000002')::uuid, uid, true, 'Belt Squat', 'weight_reps');
  insert into workouts.exercise_translations (exercise_id, locale, name) values
    ((p || '-0000-4000-8000-000000000002')::uuid, 'nb', 'Belteknebøy');
  insert into workouts.routines (id, owner_id, name) values
    ((p || '-0000-4000-8000-000000000003')::uuid, uid, 'Legs'),
    ((p || '-0000-4000-8000-000000000004')::uuid, uid, 'Old routine');
  insert into workouts.routine_exercises (id, routine_id, exercise_id, position) values
    ((p || '-0000-4000-8000-000000000005')::uuid, (p || '-0000-4000-8000-000000000003')::uuid, (p || '-0000-4000-8000-000000000002')::uuid, 0),
    ((p || '-0000-4000-8000-000000000006')::uuid, (p || '-0000-4000-8000-000000000003')::uuid, shared, 1);
  insert into workouts.workouts (id, user_id, routine_id, started_at, ended_at) values
    ((p || '-0000-4000-8000-000000000007')::uuid, uid, (p || '-0000-4000-8000-000000000003')::uuid, '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z'),
    ((p || '-0000-4000-8000-000000000008')::uuid, uid, null, '2026-12-11T17:00:00Z', '2026-12-11T18:00:00Z');
  insert into workouts.workout_exercises (id, workout_id, exercise_id, position) values
    ((p || '-0000-4000-8000-000000000009')::uuid, (p || '-0000-4000-8000-000000000007')::uuid, (p || '-0000-4000-8000-000000000002')::uuid, 0),
    ((p || '-0000-4000-8000-000000000010')::uuid, (p || '-0000-4000-8000-000000000007')::uuid, shared, 1);
  insert into workouts.sets (id, workout_exercise_id, position, weight_kg, reps) values
    ((p || '-0000-4000-8000-000000000011')::uuid, (p || '-0000-4000-8000-000000000009')::uuid, 0, 100, 5),
    ((p || '-0000-4000-8000-000000000012')::uuid, (p || '-0000-4000-8000-000000000009')::uuid, 1, 100, 5);
  insert into workouts.body_measurements (id, user_id, measured_at, weight_kg) values
    ((p || '-0000-4000-8000-000000000013')::uuid, uid, '2026-12-10T07:00:00Z', 80);
  insert into social.feed_items (workout_id, user_id, started_at, ended_at, visibility) values
    ((p || '-0000-4000-8000-000000000007')::uuid, uid, '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'followers');
  insert into hevy.links (user_id, vault_secret_id) values
    (uid, (p || '-0000-4000-8000-000000000014')::uuid);
  insert into hevy.sync_jobs (workout_id, user_id) values
    ((p || '-0000-4000-8000-000000000007')::uuid, uid);
  -- Tombstones from before the account is deleted.
  delete from workouts.workouts where id = (p || '-0000-4000-8000-000000000008')::uuid;
  delete from workouts.routines where id = (p || '-0000-4000-8000-000000000004')::uuid;
  delete from workouts.sets where id = (p || '-0000-4000-8000-000000000012')::uuid;
end;
$$;
select pg_temp.seed('aaaaaaaa');
select pg_temp.seed('bbbbbbbb');
insert into social.follows (follower_id, followee_id) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001'),
  ('bbbbbbbb-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001');

-- Rows per table of ours that mention an id with this prefix, in any column.
create function pg_temp.rows_with(p text) returns table (tbl text, n bigint) language plpgsql as $$
declare
  t record;
begin
  for t in
    select c.oid::regclass::text as name from pg_class c
    where c.relkind in ('r', 'p') and c.relnamespace::regnamespace::text in ('workouts', 'social', 'hevy')
    order by 1
  loop
    tbl := t.name;
    execute format('select count(*) from %s x where x::text like %L', t.name, '%' || p || '-%') into n;
    if n > 0 then
      return next;
    end if;
  end loop;
end;
$$;

-- Fingerprint of the other user's rows and the shared exercise. Only rows made by this test:
-- it also runs against the cloud database, where real users can sync at the same time.
create function pg_temp.untouched() returns text language plpgsql as $$
declare
  t record;
  part text;
  result text := '';
begin
  for t in
    select c.oid::regclass::text as name from pg_class c
    where c.relkind in ('r', 'p') and c.relnamespace::regnamespace::text in ('workouts', 'social', 'hevy')
    order by 1
  loop
    execute format(
      'select md5(coalesce(string_agg(x::text, ''|'' order by x::text), '''')) from %s x where x::text ~ ''(bbbbbbbb|cccccccc)-'' and x::text !~ ''aaaaaaaa-''',
      t.name
    ) into part;
    result := result || t.name || '=' || part || ' ';
  end loop;
  return result;
end;
$$;

select results_eq(
  $$ select tbl from pg_temp.rows_with('aaaaaaaa') order by tbl collate "C" $$,
  $$ values ('hevy.links'), ('hevy.sync_jobs'), ('social.feed_items'), ('social.follows'), ('social.profiles'),
     ('workouts.body_measurements'), ('workouts.exercise_translations'), ('workouts.exercises'),
     ('workouts.routine_exercises'), ('workouts.routines'), ('workouts.sets'), ('workouts.tombstones'),
     ('workouts.workout_exercises'), ('workouts.workouts') $$,
  'the leaving user has rows in every table that can hold user data'
);
select is(
  (select count(*)::int from workouts.tombstones where user_id = 'aaaaaaaa-0000-4000-8000-000000000001'),
  3,
  'the leaving user has tombstones from before'
);

-- A custom exercise in use cannot be deleted on its own: workouts must not lose exercises
-- silently. The check runs at commit, which "set constraints" brings forward here.
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000001", "role": "authenticated"}';
select throws_ok(
  $$ delete from workouts.exercises where id = 'aaaaaaaa-0000-4000-8000-000000000002';
     set constraints all immediate $$,
  '23503',
  null,
  'a custom exercise used in a workout and a routine cannot be deleted alone'
);
set constraints all deferred;
reset role;

create temp table before_delete as select pg_temp.untouched() as fingerprint;

select lives_ok(
  $$ delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000001';
     set constraints all immediate $$,
  'an account with a custom exercise in a workout and a routine can be deleted'
);
set constraints all deferred;

select is_empty(
  $$ select * from pg_temp.rows_with('aaaaaaaa') $$,
  'nothing that belongs to the deleted user is left, tombstones included'
);
select is(
  pg_temp.untouched(),
  (select fingerprint from before_delete),
  'the other user''s rows and the shared exercise are unchanged'
);
select is(
  (select count(*)::int from workouts.exercises where id in
    ('cccccccc-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000002')),
  2,
  'the shared exercise and the other user''s custom exercise are still there'
);

-- Each reference protects the exercise by itself.
delete from workouts.routines where id = 'bbbbbbbb-0000-4000-8000-000000000003';
select throws_ok(
  $$ delete from workouts.exercises where id = 'bbbbbbbb-0000-4000-8000-000000000002';
     set constraints all immediate $$,
  '23503',
  null,
  'a custom exercise used only in a workout cannot be deleted'
);
set constraints all deferred;
insert into workouts.routines (id, owner_id, name) values
  ('bbbbbbbb-0000-4000-8000-000000000015', 'bbbbbbbb-0000-4000-8000-000000000001', 'Legs 2');
insert into workouts.routine_exercises (id, routine_id, exercise_id, position) values
  ('bbbbbbbb-0000-4000-8000-000000000016', 'bbbbbbbb-0000-4000-8000-000000000015', 'bbbbbbbb-0000-4000-8000-000000000002', 0);
delete from workouts.workouts where id = 'bbbbbbbb-0000-4000-8000-000000000007';
select throws_ok(
  $$ delete from workouts.exercises where id = 'bbbbbbbb-0000-4000-8000-000000000002';
     set constraints all immediate $$,
  '23503',
  null,
  'a custom exercise used only in a routine cannot be deleted'
);

select * from finish();
rollback;
