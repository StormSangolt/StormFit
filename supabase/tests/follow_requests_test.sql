-- Private profiles and follow requests (#8), as the app does it: with the authenticated role.
-- ola (o) has a private profile; kari (k) asks to follow; per (p) is a stranger.
begin;
select plan(17);

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000008', 'requests-ola@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000008', 'requests-kari@example.com'),
  ('cccccccc-0000-4000-8000-000000000008', 'requests-per@example.com');
insert into social.feed_items (workout_id, user_id, started_at, ended_at, visibility) values
  ('dddddddd-0000-4000-8000-000000000008', 'aaaaaaaa-0000-4000-8000-000000000008',
   '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'followers');

create function pg_temp.act_as(p_user text) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.follow_ola() returns setof text language sql as $$
  insert into social.follows (follower_id, followee_id)
  values ('bbbbbbbb-0000-4000-8000-000000000008', 'aaaaaaaa-0000-4000-8000-000000000008')
  on conflict (follower_id, followee_id) do nothing returning status;
$$;
create function pg_temp.olas_workouts() returns int language sql as $$
  select count(*)::int from social.feed_items where user_id = 'aaaaaaaa-0000-4000-8000-000000000008';
$$;

set local role authenticated;

-- Making a profile private.
select pg_temp.act_as('cccccccc-0000-4000-8000-000000000008');
select is_empty(
  $$ update social.profiles set is_private = true where id = 'aaaaaaaa-0000-4000-8000-000000000008' returning 1 $$,
  'nobody can make someone else''s profile private'
);
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000008');
select results_eq(
  $$ update social.profiles set is_private = true where id = 'aaaaaaaa-0000-4000-8000-000000000008' returning is_private $$,
  $$ values (true) $$,
  'ola can make their own profile private'
);

-- Sending a request.
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000008');
select results_eq('select pg_temp.follow_ola()', $$ values ('pending') $$, 'following a private profile becomes a request');
select is(pg_temp.olas_workouts(), 0, 'the sender sees no workouts before the request is accepted');
select is_empty(
  $$ update social.follows set status = 'accepted' where follower_id = 'bbbbbbbb-0000-4000-8000-000000000008' returning 1 $$,
  'the sender cannot accept their own request'
);

-- A third user neither sees nor answers it.
select pg_temp.act_as('cccccccc-0000-4000-8000-000000000008');
select is_empty(
  $$ select 1 from social.follows where followee_id = 'aaaaaaaa-0000-4000-8000-000000000008' $$,
  'a third user cannot see the request'
);
select is_empty(
  $$ update social.follows set status = 'accepted' where followee_id = 'aaaaaaaa-0000-4000-8000-000000000008' returning 1 $$,
  'a third user cannot accept the request'
);

-- Declining.
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000008');
select results_eq(
  $$ select follower_id from social.follows where followee_id = 'aaaaaaaa-0000-4000-8000-000000000008' and status = 'pending' $$,
  $$ values ('bbbbbbbb-0000-4000-8000-000000000008'::uuid) $$,
  'ola sees who asks'
);
select results_eq(
  $$ delete from social.follows where follower_id = 'bbbbbbbb-0000-4000-8000-000000000008'
     and followee_id = 'aaaaaaaa-0000-4000-8000-000000000008' and status = 'pending' returning status $$,
  $$ values ('pending') $$,
  'ola can decline the request'
);
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000008');
select is(pg_temp.olas_workouts(), 0, 'the sender still sees no workouts after a decline');

-- Withdrawing.
select results_eq('select pg_temp.follow_ola()', $$ values ('pending') $$, 'a declined user can ask again');
select results_eq(
  $$ delete from social.follows where follower_id = 'bbbbbbbb-0000-4000-8000-000000000008'
     and followee_id = 'aaaaaaaa-0000-4000-8000-000000000008' returning status $$,
  $$ values ('pending') $$,
  'the sender can withdraw the request'
);
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000008');
select is_empty(
  $$ update social.follows set status = 'accepted' where follower_id = 'bbbbbbbb-0000-4000-8000-000000000008'
     and followee_id = 'aaaaaaaa-0000-4000-8000-000000000008' returning status $$,
  'accepting a withdrawn request does not bring it back'
);

-- Accepting.
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000008');
select results_eq('select pg_temp.follow_ola()', $$ values ('pending') $$, 'the request is sent again');
select pg_temp.act_as('aaaaaaaa-0000-4000-8000-000000000008');
select results_eq(
  $$ update social.follows set status = 'accepted' where follower_id = 'bbbbbbbb-0000-4000-8000-000000000008'
     and followee_id = 'aaaaaaaa-0000-4000-8000-000000000008' returning status $$,
  $$ values ('accepted') $$,
  'ola can accept the request'
);
select pg_temp.act_as('bbbbbbbb-0000-4000-8000-000000000008');
select is(pg_temp.olas_workouts(), 1, 'an accepted follower sees the workouts');
select pg_temp.act_as('cccccccc-0000-4000-8000-000000000008');
select is(pg_temp.olas_workouts(), 0, 'a third user still sees none');

select * from finish();
rollback;
