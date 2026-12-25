begin;
select plan(15);

-- #28: a signed-in user deletes their own account, and only that one.
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-000000000028', 'leaving28@example.com'),
  ('bbbbbbbb-0000-4000-8000-000000000028', 'staying28@example.com');
insert into auth.sessions (id, user_id) values
  ('aaaaaaaa-0000-4000-8000-000000000128', 'aaaaaaaa-0000-4000-8000-000000000028'),
  ('bbbbbbbb-0000-4000-8000-000000000128', 'bbbbbbbb-0000-4000-8000-000000000028');
insert into workouts.workouts (id, user_id, started_at, ended_at, notes) values
  ('aaaaaaaa-0000-4000-8000-000000000228', 'aaaaaaaa-0000-4000-8000-000000000028', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'private note'),
  ('bbbbbbbb-0000-4000-8000-000000000228', 'bbbbbbbb-0000-4000-8000-000000000028', '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'their note');
insert into social.follows (follower_id, followee_id) values
  ('bbbbbbbb-0000-4000-8000-000000000028', 'aaaaaaaa-0000-4000-8000-000000000028');

-- Messages about each user, waiting and archived. Only rows made here are counted, so the test
-- is safe against queues that are not empty.
select events.publish(name, jsonb_build_object('workoutId', id, 'userId', user_id, 'notes', notes))
from workouts.workouts, unnest(array['workout.completed.v2', 'workout.completed.v3']) name
where id in ('aaaaaaaa-0000-4000-8000-000000000228', 'bbbbbbbb-0000-4000-8000-000000000228');
insert into pgmq.a_social_workout_events (msg_id, read_ct, enqueued_at, vt, message)
select -row_number() over (), 1, now(), now(), jsonb_build_object('payload', jsonb_build_object('userId', id))
from auth.users
where id in ('aaaaaaaa-0000-4000-8000-000000000028', 'bbbbbbbb-0000-4000-8000-000000000028');

-- An event that names the user in another field.
insert into pgmq.a_hevy_workout_events (msg_id, read_ct, enqueued_at, vt, message) values
  (-1, 1, now(), now(), '{"payload": {"followerId": "cccccccc-0000-4000-8000-000000000028", "followeeId": "aaaaaaaa-0000-4000-8000-000000000028"}}');

-- Supabase Auth's log: by user id, by the email alone (other capitals), and as the target of an admin action.
insert into auth.audit_log_entries (id, payload, created_at) values
  ('aaaaaaaa-0000-4000-8000-000000000328', '{"action": "login", "actor_id": "aaaaaaaa-0000-4000-8000-000000000028", "actor_username": "leaving28@example.com"}', now()),
  ('aaaaaaaa-0000-4000-8000-000000000428', '{"action": "user_repeated_signup", "actor_username": "Leaving28@example.com"}', now()),
  ('aaaaaaaa-0000-4000-8000-000000000528', '{"action": "user_modified", "actor_id": "00000000-0000-0000-0000-000000000000", "traits": {"user_id": "aaaaaaaa-0000-4000-8000-000000000028", "user_email": "leaving28@example.com"}}', now()),
  ('bbbbbbbb-0000-4000-8000-000000000328', '{"action": "login", "actor_id": "bbbbbbbb-0000-4000-8000-000000000028", "actor_username": "staying28@example.com"}', now());

create function pg_temp.messages(p_user text) returns int language sql as $$
  select count(*)::int from (
    select message from pgmq.q_social_workout_events
    union all select message from pgmq.a_social_workout_events
    union all select message from pgmq.q_hevy_workout_events
    union all select message from pgmq.a_hevy_workout_events
  ) m where message::text like '%' || p_user || '%';
$$;

select is(pg_temp.messages('aaaaaaaa-0000-4000-8000-000000000028'), 4, 'the leaving user has messages in the queues and an archive');
select is(pg_temp.messages('bbbbbbbb-0000-4000-8000-000000000028'), 3, 'so does the other user');

-- Who may call it.
set local role anon;
select throws_ok('select public.delete_own_account()', '42501', null, 'someone who is not signed in cannot call it');
reset role;
set local role authenticated;
set local request.jwt.claims = '{"role": "authenticated"}';
select throws_ok('select public.delete_own_account()', '42501', 'not signed in', 'a call without a user is refused');
select throws_ok(
  $$ select events.forget_user('bbbbbbbb-0000-4000-8000-000000000028') $$,
  '42501', null, 'a user cannot remove messages directly'
);

set local request.jwt.claims = '{"sub": "aaaaaaaa-0000-4000-8000-000000000028", "role": "authenticated"}';
select lives_ok('select public.delete_own_account()', 'a signed-in user can delete their own account');
reset role;
set constraints all immediate;
set constraints all deferred;

select is(
  (select count(*)::int from auth.users where id = 'aaaaaaaa-0000-4000-8000-000000000028')
  + (select count(*)::int from auth.sessions where user_id = 'aaaaaaaa-0000-4000-8000-000000000028'),
  0, 'the sign-in and its sessions are gone'
);
select is(
  (select count(*)::int from workouts.workouts where user_id = 'aaaaaaaa-0000-4000-8000-000000000028')
  + (select count(*)::int from social.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000028')
  + (select count(*)::int from social.follows where followee_id = 'aaaaaaaa-0000-4000-8000-000000000028'),
  0, 'workouts, profile and followers are gone'
);
select is(
  pg_temp.messages('aaaaaaaa-0000-4000-8000-000000000028'), 0,
  'no message about the user is left, not even the workout.deleted.v1 the deletion itself sends'
);

select is(
  (select count(*)::int from auth.audit_log_entries
    where payload::text ilike '%leaving28@example.com%' or payload::text like '%aaaaaaaa-0000-4000-8000-000000000028%'),
  0, 'Supabase Auth''s log has neither the email address nor the user id'
);
select is(
  (select count(*)::int from auth.audit_log_entries where id = 'bbbbbbbb-0000-4000-8000-000000000328'),
  1, 'the log rows of the other user are kept'
);
select is(
  (select count(*)::int from auth.users where id = 'bbbbbbbb-0000-4000-8000-000000000028')
  + (select count(*)::int from auth.sessions where user_id = 'bbbbbbbb-0000-4000-8000-000000000028')
  + (select count(*)::int from social.profiles where id = 'bbbbbbbb-0000-4000-8000-000000000028')
  + (select count(*)::int from workouts.workouts where user_id = 'bbbbbbbb-0000-4000-8000-000000000028'),
  4, 'the other user keeps the account, session, profile and workout'
);
select is(pg_temp.messages('bbbbbbbb-0000-4000-8000-000000000028'), 3, 'and their messages');

-- The answer can get lost on the way: the phone then asks again with the same token.
set local role authenticated;
select lives_ok('select public.delete_own_account()', 'deleting again does nothing and does not fail');
reset role;
select is(
  (select count(*)::int from auth.users where id = 'bbbbbbbb-0000-4000-8000-000000000028'),
  1, 'and the other user is still there'
);

select * from finish();
rollback;
