begin;
select plan(8);

-- #6: users are found by username, and only with the fields that identify them.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'me@example.com'),
  ('00000000-0000-0000-0000-0000000000c2', 'ola@example.com'),
  ('00000000-0000-0000-0000-0000000000c3', 'kari@example.com');
update social.profiles set username = 'zq_ola', display_name = 'Ola' where id = '00000000-0000-0000-0000-0000000000c2';
update social.profiles set username = 'zqxkari', is_private = true where id = '00000000-0000-0000-0000-0000000000c3';
insert into social.feed_items (workout_id, user_id, started_at, ended_at, visibility) values
  ('00000000-0000-4000-8000-0000000000c4', '00000000-0000-0000-0000-0000000000c3',
   '2026-12-01T08:00:00Z', '2026-12-01T09:00:00Z', 'public');

select ok(not has_any_column_privilege('anon', 'social.profiles', 'select'), 'anon cannot read profiles');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000c1", "role": "authenticated"}';

select results_eq(
  $$ select username, display_name from social.profiles where username like 'zq\_o%' $$,
  $$ values ('zq_ola'::text, 'Ola'::text) $$,
  'the start of a username finds the user, and an escaped underscore is literal'
);
select results_eq(
  $$ select username, is_private from social.profiles where username like 'zqx%' $$,
  $$ values ('zqxkari'::text, true) $$,
  'a private profile can be found and says that it is private'
);
select is_empty(
  $$ select 1 from social.feed_items where user_id = '00000000-0000-0000-0000-0000000000c3' $$,
  'a private profile shows no workouts to someone who does not follow it'
);
select throws_ok('select locale from social.profiles', '42501', null, 'locale is not readable');
select throws_ok('select created_at from social.profiles', '42501', null, 'created_at is not readable');
select throws_ok('select updated_at from social.profiles', '42501', null, 'updated_at is not readable');

select lives_ok(
  $$ update social.profiles set username = 'zq_me', locale = 'nb' where id = '00000000-0000-0000-0000-0000000000c1' $$,
  'the user can still update their own profile'
);

select * from finish();
rollback;
