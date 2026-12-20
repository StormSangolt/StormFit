begin;
select plan(5);

-- Every table in a service schema must have RLS enabled.
select is_empty(
  $$
    select n.nspname || '.' || c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('workouts', 'social', 'hevy', 'events')
      and c.relkind = 'r'
      and not c.relrowsecurity
  $$,
  'RLS is enabled on every service table'
);

-- The app role cannot reach the server-only schemas.
select ok(not has_schema_privilege('authenticated', 'hevy', 'usage'), 'authenticated has no access to hevy');
select ok(not has_schema_privilege('authenticated', 'events', 'usage'), 'authenticated has no access to events');

-- A signup creates a profile.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'b@example.com');
select is(
  (select count(*)::int from social.profiles where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b')),
  2,
  'profiles are created for new users'
);

-- Following a private profile becomes a request, even if the client says accepted.
update social.profiles set is_private = true where id = '00000000-0000-0000-0000-00000000000b';
insert into social.follows (follower_id, followee_id, status)
  values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'accepted');
select is(
  (select status from social.follows where follower_id = '00000000-0000-0000-0000-00000000000a'),
  'pending',
  'following a private profile creates a pending request'
);

select * from finish();
rollback;
