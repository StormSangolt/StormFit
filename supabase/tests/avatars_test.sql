begin;
select plan(13);

-- #2: a user adds and removes only their own profile pictures, and nobody can overwrite one.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'me@example.com'),
  ('00000000-0000-0000-0000-0000000000d2', 'ola@example.com');
insert into storage.objects (bucket_id, name) values
  ('avatars', '00000000-0000-0000-0000-0000000000d2/11111111-1111-4111-8111-111111111111.jpg');

select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars' $$,
  $$ values (true, 1048576::bigint, array['image/jpeg']) $$,
  'the bucket takes only JPEG files of up to 1 MB'
);

set local role anon;
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
     ('avatars', '00000000-0000-0000-0000-0000000000d1/22222222-2222-4222-8222-222222222222.jpg') $$,
  '42501', null, 'someone signed out cannot add a picture'
);
select is_empty($$ select 1 from storage.objects where bucket_id = 'avatars' $$, 'someone signed out cannot list pictures');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000d1", "role": "authenticated"}';

select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values
     ('avatars', '00000000-0000-0000-0000-0000000000d1/22222222-2222-4222-8222-222222222222.jpg') $$,
  'a user can add a picture in their own folder'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
     ('avatars', '00000000-0000-0000-0000-0000000000d2/33333333-3333-4333-8333-333333333333.jpg') $$,
  '42501', null, 'a user cannot add a picture in the folder of someone else'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-0000000000d1/me.jpg') $$,
  '42501', null, 'a picture must have a random name'
);
select results_eq(
  $$ select name from storage.objects where bucket_id = 'avatars' $$,
  $$ values ('00000000-0000-0000-0000-0000000000d1/22222222-2222-4222-8222-222222222222.jpg'::text) $$,
  'a user lists only their own pictures'
);
with changed as (update storage.objects set metadata = '{}' where bucket_id = 'avatars' returning 1)
select is((select count(*)::int from changed), 0, 'nobody can overwrite a picture, not even their own');

select lives_ok(
  $$ update social.profiles set avatar_url = '00000000-0000-0000-0000-0000000000d1/22222222-2222-4222-8222-222222222222.jpg'
     where id = '00000000-0000-0000-0000-0000000000d1' $$,
  'a user can show their own picture on the profile'
);
select throws_ok(
  $$ update social.profiles set avatar_url = 'https://example.com/a.jpg' where id = '00000000-0000-0000-0000-0000000000d1' $$,
  '23514', null, 'the profile cannot point to another server'
);
select throws_ok(
  $$ update social.profiles set avatar_url = '00000000-0000-0000-0000-0000000000d2/11111111-1111-4111-8111-111111111111.jpg'
     where id = '00000000-0000-0000-0000-0000000000d1' $$,
  '23514', null, 'the profile cannot show the picture of someone else'
);
select policies_are('storage', 'objects', array['avatars: read own', 'avatars: add own', 'avatars: remove own'],
  'there are no other rules for files');

reset role;
delete from auth.users where id = '00000000-0000-0000-0000-0000000000d1';
set local role authenticated;
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values
     ('avatars', '00000000-0000-0000-0000-0000000000d1/44444444-4444-4444-8444-444444444444.jpg') $$,
  '42501', null, 'a sign-in left over from a deleted account cannot add a picture'
);

select * from finish();
rollback;
