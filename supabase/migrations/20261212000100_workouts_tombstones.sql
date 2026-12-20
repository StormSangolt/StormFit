-- workout-service: tombstones for deleted workouts and routines (#173).
-- Pull deletes a local row only when the server says it was deleted, never because
-- it is missing from a response (empty project, RLS filter or a paging gap).

create table workouts.tombstones (
  entity_id uuid primary key,
  kind text not null check (kind in ('workout', 'routine')),
  user_id uuid not null references auth.users (id) on delete cascade,
  deleted_at timestamptz not null default now()
);
-- Pull reads one user's tombstones ordered by entity_id (paged).
create index tombstones_user_id_entity_id_idx on workouts.tombstones (user_id, entity_id);

grant select on workouts.tombstones to authenticated;
grant all on workouts.tombstones to service_role;

alter table workouts.tombstones enable row level security;

-- Owner may read own tombstones. Only the triggers below (security definer) write them.
create policy "tombstones: read own"
  on workouts.tombstones for select to authenticated
  using (user_id = (select auth.uid()));

create function workouts.write_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner uuid;
  entity_kind text;
begin
  if tg_table_name = 'workouts' then
    owner := old.user_id;
    entity_kind := 'workout';
  else
    owner := old.owner_id;
    entity_kind := 'routine';
  end if;
  -- Templates have no owner. When an account is deleted its rows cascade-delete;
  -- the user row is already gone then, so no tombstone is written.
  if owner is null or not exists (select 1 from auth.users u where u.id = owner) then
    return old;
  end if;
  insert into workouts.tombstones (entity_id, kind, user_id)
  values (old.id, entity_kind, owner)
  on conflict (entity_id) do update set deleted_at = now(), kind = excluded.kind, user_id = excluded.user_id;
  return old;
end;
$$;

-- A row pushed again with the same id (another phone had pending edits) is alive again.
-- Only the same owner's tombstone of the same kind is cleared, so another user
-- inserting a row with a known id cannot undo someone else's deletion.
create function workouts.clear_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'workouts' then
    delete from workouts.tombstones
    where entity_id = new.id and kind = 'workout' and user_id = new.user_id;
  else
    delete from workouts.tombstones
    where entity_id = new.id and kind = 'routine' and user_id = new.owner_id;
  end if;
  return new;
end;
$$;

revoke all on function workouts.write_tombstone() from public, anon, authenticated;
revoke all on function workouts.clear_tombstone() from public, anon, authenticated;

create trigger workouts_write_tombstone
  after delete on workouts.workouts
  for each row execute function workouts.write_tombstone();
create trigger routines_write_tombstone
  after delete on workouts.routines
  for each row execute function workouts.write_tombstone();
create trigger workouts_clear_tombstone
  after insert on workouts.workouts
  for each row execute function workouts.clear_tombstone();
create trigger routines_clear_tombstone
  after insert on workouts.routines
  for each row execute function workouts.clear_tombstone();
