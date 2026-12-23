begin;
select plan(13);

-- #255: the username is chosen when the account is created, and only one user can have it.
select lives_ok(
  $$ insert into auth.users (id, email, raw_user_meta_data) values
    ('aaaaaaaa-0000-4000-8000-000000000255', 'first255@example.com', '{"username": " Test_User255 "}') $$,
  'an account with a free username is created'
);
select is(
  (select username from social.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000255'),
  'test_user255', 'the profile has the username, in lower case'
);

select throws_ok(
  $$ insert into auth.users (id, email, raw_user_meta_data) values
    ('bbbbbbbb-0000-4000-8000-000000000255', 'second255@example.com', '{"username": "TEST_user255"}') $$,
  '23505', null, 'a taken username is refused, also with other capitals'
);
select is(
  (select count(*)::int from auth.users where id = 'bbbbbbbb-0000-4000-8000-000000000255'),
  0, 'and no account is left behind'
);
select throws_ok(
  $$ insert into auth.users (id, email, raw_user_meta_data) values
    ('bbbbbbbb-0000-4000-8000-000000000255', 'second255@example.com', '{"username": "<b>no</b>"}') $$,
  '23514', null, 'a username with other characters is refused by the server'
);

-- Older versions of the app send no username.
select lives_ok(
  $$ insert into auth.users (id, email, raw_user_meta_data) values
    ('bbbbbbbb-0000-4000-8000-000000000255', 'second255@example.com', '{}'),
    ('cccccccc-0000-4000-8000-000000000255', 'third255@example.com', null) $$,
  'accounts without a username can still be created'
);
select is(
  (select count(*)::int from social.profiles
    where id in ('bbbbbbbb-0000-4000-8000-000000000255', 'cccccccc-0000-4000-8000-000000000255') and username is null),
  2, 'and have a profile without one'
);

set local role anon;
select is(public.is_username_taken('Test_User255'), true, 'before sign-in, a taken name can be told apart');
select is(public.is_username_taken('free_255'), false, 'from a free one');
reset role;

-- An account from before this feature picks its name in Settings.
set local role authenticated;
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-4000-8000-000000000255", "role": "authenticated"}';
select throws_ok(
  $$ update social.profiles set username = 'test_user255' where id = 'bbbbbbbb-0000-4000-8000-000000000255' $$,
  '23505', null, 'an existing user cannot take a name that is in use'
);
select lives_ok(
  $$ update social.profiles set username = 'second_255' where id = 'bbbbbbbb-0000-4000-8000-000000000255' $$,
  'but can take a free one'
);
update social.profiles set username = 'stolen_255' where id = 'aaaaaaaa-0000-4000-8000-000000000255';
reset role;
select is(
  (select username from social.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000255'),
  'test_user255', 'and cannot change the name of someone else'
);
select is(
  (select username from social.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000255'),
  'second_255', 'the user has the new name'
);

select * from finish();
rollback;
