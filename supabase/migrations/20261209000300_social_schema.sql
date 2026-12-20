-- social-service: owns profiles, follows and the feed read model.
-- The feed is built from workout events; it never queries the workouts schema.

create schema social;
grant usage on schema social to authenticated, service_role;

create table social.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text unique check (username ~ '^[a-z0-9_]{3,20}$'),
  display_name text check (length(display_name) <= 60),
  avatar_url text,
  is_private boolean not null default false,
  locale text check (locale in ('nb', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table social.follows (
  follower_id uuid not null references social.profiles (id) on delete cascade,
  followee_id uuid not null references social.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  constraint follows_not_self check (follower_id <> followee_id)
);
create index follows_followee_id_idx on social.follows (followee_id);

-- Feed read model: one row per workout, written only by the event consumer.
create table social.feed_items (
  workout_id uuid primary key,
  user_id uuid not null references social.profiles (id) on delete cascade,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  notes text,
  visibility text not null check (visibility in ('public', 'followers', 'private')),
  -- exercises, sets, volume: shape defined by workout.completed.v1.
  summary jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
create index feed_items_user_id_ended_at_idx on social.feed_items (user_id, ended_at desc);

-- Idempotency for the event consumer: an event id is handled at most once.
create table social.processed_events (
  event_id uuid primary key,
  processed_at timestamptz not null default now()
);

-- Create a profile for every new auth user.
create function social.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into social.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function social.handle_new_user();

-- Following an open profile is accepted at once; a private profile gets a
-- request. The server decides, so the client can't skip the approval.
create function social.set_follow_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.status := case
      when (select p.is_private from social.profiles p where p.id = new.followee_id) then 'pending'
      else 'accepted'
    end;
  elsif new.follower_id <> old.follower_id or new.followee_id <> old.followee_id then
    raise exception 'follower_id and followee_id cannot change';
  elsif old.status = 'accepted' and new.status <> 'accepted' then
    raise exception 'an accepted follow cannot go back to pending';
  end if;
  return new;
end;
$$;

create trigger follows_set_status
  before insert or update on social.follows
  for each row execute function social.set_follow_status();

create function social.publish_user_followed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform events.publish('user.followed.v1', jsonb_build_object(
    'followerId', new.follower_id,
    'followeeId', new.followee_id,
    'status', new.status
  ));
  return null;
end;
$$;

create trigger follows_publish_user_followed
  after insert on social.follows
  for each row execute function social.publish_user_followed();

-- Grants ---------------------------------------------------------------------

grant select on social.profiles, social.follows, social.feed_items to authenticated;
grant update (username, display_name, avatar_url, is_private, locale, updated_at) on social.profiles to authenticated;
grant insert (follower_id, followee_id) on social.follows to authenticated;
grant update (status) on social.follows to authenticated;
grant delete on social.follows to authenticated;
grant all on all tables in schema social to service_role;

-- Row Level Security -----------------------------------------------------------

alter table social.profiles enable row level security;
alter table social.follows enable row level security;
alter table social.feed_items enable row level security;
alter table social.processed_events enable row level security;

-- Profiles are discoverable (needed to follow). Private only hides workouts.
create policy "profiles: read all"
  on social.profiles for select to authenticated
  using (true);
create policy "profiles: update own"
  on social.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "follows: read own edges"
  on social.follows for select to authenticated
  using ((select auth.uid()) in (follower_id, followee_id));
create policy "follows: follow as self"
  on social.follows for insert to authenticated
  with check (follower_id = (select auth.uid()));
create policy "follows: followee accepts"
  on social.follows for update to authenticated
  using (followee_id = (select auth.uid()))
  with check (followee_id = (select auth.uid()) and status = 'accepted');
create policy "follows: either side removes"
  on social.follows for delete to authenticated
  using ((select auth.uid()) in (follower_id, followee_id));

create policy "feed_items: own and accepted followees"
  on social.feed_items for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      visibility <> 'private'
      and exists (
        select 1 from social.follows f
        where f.follower_id = (select auth.uid())
          and f.followee_id = feed_items.user_id
          and f.status = 'accepted'
      )
    )
  );

-- processed_events: no policies, service_role only.
