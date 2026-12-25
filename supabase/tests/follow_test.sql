-- Following an open profile (#7), as the app does it: with the authenticated role.
begin;
select plan(10);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000007', 'follow-a@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000007', 'follow-b@example.com'),
  ('cccccccc-0000-4000-8000-000000000007', 'follow-c@example.com');

set local role authenticated;
set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000007", "role": "authenticated"}';

select results_eq(
  $$ insert into social.follows (follower_id, followee_id)
     values ('aaaaaaaa-0000-4000-8000-000000000007', 'bbbbbbbb-0000-4000-8000-000000000007')
     on conflict (follower_id, followee_id) do nothing returning status $$,
  $$ values ('accepted') $$,
  'following an open profile is accepted at once, and the follower gets the status back'
);
select is_empty(
  $$ insert into social.follows (follower_id, followee_id)
     values ('aaaaaaaa-0000-4000-8000-000000000007', 'bbbbbbbb-0000-4000-8000-000000000007')
     on conflict (follower_id, followee_id) do nothing returning status $$,
  'following again changes nothing and is not an error'
);
select throws_ok(
  $$ insert into social.follows (follower_id, followee_id, status)
     values ('aaaaaaaa-0000-4000-8000-000000000007', 'cccccccc-0000-4000-8000-000000000007', 'accepted') $$,
  '42501', null, 'the app cannot send a status'
);
select throws_ok(
  $$ insert into social.follows (follower_id, followee_id)
     values ('cccccccc-0000-4000-8000-000000000007', 'bbbbbbbb-0000-4000-8000-000000000007') $$,
  '42501', null, 'nobody can follow on behalf of someone else'
);
select throws_ok(
  $$ insert into social.follows (follower_id, followee_id)
     values ('aaaaaaaa-0000-4000-8000-000000000007', 'aaaaaaaa-0000-4000-8000-000000000007') $$,
  '23514', null, 'nobody can follow themselves'
);

-- A third user neither sees nor removes the follow.
set local request.jwt.claims = '{"sub": "cccccccc-0000-4000-8000-000000000007", "role": "authenticated"}';
select is_empty($$ select 1 from social.follows $$, 'a third user cannot see the follow');
select is_empty(
  $$ delete from social.follows where follower_id = 'aaaaaaaa-0000-4000-8000-000000000007' returning 1 $$,
  'a third user cannot remove the follow'
);

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000007", "role": "authenticated"}';
select results_eq(
  $$ delete from social.follows
     where follower_id = 'aaaaaaaa-0000-4000-8000-000000000007' and followee_id = 'bbbbbbbb-0000-4000-8000-000000000007'
     returning status $$,
  $$ values ('accepted') $$,
  'the follower can stop following'
);
select is_empty($$ select 1 from social.follows $$, 'the follow is gone');

-- The one being followed can remove a follower too.
insert into social.follows (follower_id, followee_id)
  values ('aaaaaaaa-0000-4000-8000-000000000007', 'bbbbbbbb-0000-4000-8000-000000000007');
set local request.jwt.claims = '{"sub": "bbbbbbbb-0000-4000-8000-000000000007", "role": "authenticated"}';
select results_eq(
  $$ delete from social.follows where follower_id = 'aaaaaaaa-0000-4000-8000-000000000007' returning status $$,
  $$ values ('accepted') $$,
  'the followee can remove a follower'
);

select * from finish();
rollback;
