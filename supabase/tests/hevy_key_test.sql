begin;
select plan(29);

-- Obviously fake keys. Also runs against the cloud database, so only this test's own rows are
-- looked at, and everything is rolled back.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000018', 'hevy-owner@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000018', 'hevy-other@example.com');

-- What the server has stored for a user, read as the database owner.
create function pg_temp.stored_key(p_user uuid) returns text language sql as $$
  select s.decrypted_secret from hevy.links l join vault.decrypted_secrets s on s.id = l.vault_secret_id
  where l.user_id = p_user
$$;
create temp table seen_secrets (label text primary key, id uuid);

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000018", "role": "authenticated"}';

select is(public.has_hevy_key(), false, 'no key before one is saved');
select is(public.save_hevy_key('FAKE-HEVY-KEY-FOR-TESTS-0001'), true, 'the owner can save a key');
select is(public.has_hevy_key(), true, 'the owner learns that a key exists');

-- The owner cannot read it back.
select throws_ok('select * from vault.decrypted_secrets', '42501', null, 'the owner cannot read decrypted secrets');
select throws_ok('select * from vault.secrets', '42501', null, 'the owner cannot read encrypted secrets');
select throws_ok('select * from hevy.links', '42501', null, 'the owner cannot read the link to the secret');

-- Nor can another user, who also cannot see that it exists or remove it.
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-4000-8000-000000000018", "role": "authenticated"}';
select is(public.has_hevy_key(), false, 'another user does not see that the key exists');
select throws_ok('select * from vault.decrypted_secrets', '42501', null, 'another user cannot read decrypted secrets');
select throws_ok('select * from hevy.links', '42501', null, 'another user cannot read the link to the secret');
select lives_ok('select public.remove_hevy_key()', 'another user can only remove their own key');

-- Nor without signing in.
set local role anon;
set local request.jwt.claims = '{"role": "anon"}';
select throws_ok($$ select public.save_hevy_key('FAKE-HEVY-KEY-FOR-TESTS-0009') $$, '42501', null, 'anon cannot save a key');
select throws_ok('select public.has_hevy_key()', '42501', null, 'anon cannot ask for a key');
select throws_ok('select public.remove_hevy_key()', '42501', null, 'anon cannot remove a key');
reset role;

select is(
  pg_temp.stored_key('aaaaaaaa-0000-4000-8000-000000000018'), 'FAKE-HEVY-KEY-FOR-TESTS-0001',
  'the key is in Vault, untouched by the other user'
);
select ok(
  (select s.secret not like '%FAKE-HEVY-KEY%' from vault.secrets s join hevy.links l on l.vault_secret_id = s.id
   where l.user_id = 'aaaaaaaa-0000-4000-8000-000000000018'),
  'the key is stored encrypted'
);
-- The functions the app can call about the key answer yes/no or nothing. What hevy_sync_status has is
-- tested in hevy_worker_test.sql.
select results_eq(
  $$ select p.proname::text collate "C", p.prorettype::regtype::text collate "C" from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.proname like '%hevy%' order by 1 $$,
  $$ values ('has_hevy_key' collate "C", 'boolean' collate "C"), ('hevy_sync_status', 'jsonb'), ('remove_hevy_key', 'void'),
     ('retry_hevy_sync', 'integer'), ('save_hevy_key', 'boolean') $$,
  'no function returns the key'
);

-- Replacing.
insert into seen_secrets select 'first', vault_secret_id from hevy.links where user_id = 'aaaaaaaa-0000-4000-8000-000000000018';
set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000018", "role": "authenticated"}';
select is(public.save_hevy_key('FAKE-HEVY-KEY-FOR-TESTS-0002'), true, 'the owner can replace the key');
select is(public.save_hevy_key('too-short'), false, 'a key that is too short is refused');
select is(public.save_hevy_key('FAKE HEVY KEY WITH SPACES 0003'), false, 'a key with spaces is refused');
select is(public.save_hevy_key(repeat('x', 201)), false, 'a key that is too long is refused');
select is(public.save_hevy_key(null), false, 'no key is refused');
reset role;
select is(
  pg_temp.stored_key('aaaaaaaa-0000-4000-8000-000000000018'), 'FAKE-HEVY-KEY-FOR-TESTS-0002',
  'the new key is stored, and refused keys do not touch it'
);
select is_empty(
  $$ select s.id from vault.secrets s join seen_secrets o on o.id = s.id $$,
  'the replaced key is gone from Vault'
);

-- Removing.
insert into seen_secrets select 'second', vault_secret_id from hevy.links where user_id = 'aaaaaaaa-0000-4000-8000-000000000018';
set local role authenticated;
select lives_ok('select public.remove_hevy_key()', 'the owner can remove the key');
select is(public.has_hevy_key(), false, 'no key after it is removed');
select lives_ok('select public.remove_hevy_key()', 'removing again does nothing');
select is(public.save_hevy_key('FAKE-HEVY-KEY-FOR-TESTS-0004'), true, 'a key can be saved again');
reset role;
insert into seen_secrets select 'third', vault_secret_id from hevy.links where user_id = 'aaaaaaaa-0000-4000-8000-000000000018';
select results_eq(
  $$ select o.label from vault.secrets s join seen_secrets o on o.id = s.id $$,
  $$ values ('third') $$,
  'the removed key is gone from Vault'
);

-- Deleting the account.
delete from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000018';
select is_empty(
  $$ select s.id from vault.secrets s join seen_secrets o on o.id = s.id $$,
  'deleting the account removes the key from Vault'
);

select * from finish();
rollback;
