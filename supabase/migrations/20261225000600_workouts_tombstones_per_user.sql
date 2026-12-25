-- workout-service: one tombstone per user and row, so each user's deletions are kept apart.

alter table workouts.tombstones drop constraint tombstones_pkey;
alter table workouts.tombstones add primary key (user_id, entity_id);
-- The primary key now covers it: pull reads one user's tombstones ordered by entity_id.
drop index workouts.tombstones_user_id_entity_id_idx;

create or replace function workouts.write_tombstone()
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
  elsif tg_table_name = 'routines' then
    owner := old.owner_id;
    entity_kind := 'routine';
  elsif tg_table_name = 'body_measurements' then
    owner := old.user_id;
    entity_kind := 'body_measurement';
  else
    raise exception 'unexpected table for write_tombstone: %', tg_table_name;
  end if;
  -- Templates have no owner. When an account is deleted its rows cascade-delete;
  -- the user row is already gone then, so no tombstone is written.
  if owner is null or not exists (select 1 from auth.users u where u.id = owner) then
    return old;
  end if;
  insert into workouts.tombstones (entity_id, kind, user_id)
  values (old.id, entity_kind, owner)
  on conflict (user_id, entity_id) do update set deleted_at = now(), kind = excluded.kind;
  return old;
end;
$$;

-- As before (#64), but a tombstone is only written over or dropped for its own user.
create or replace function workouts.track_child_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  child record;
  owner uuid;
  entity_kind text;
begin
  if tg_op = 'DELETE' then
    child := old;
  else
    child := new;
  end if;

  if tg_table_name = 'routine_exercises' then
    entity_kind := 'routine_exercise';
    select r.owner_id into owner from workouts.routines r where r.id = child.routine_id;
  elsif tg_table_name = 'workout_exercises' then
    entity_kind := 'workout_exercise';
    select w.user_id into owner from workouts.workouts w where w.id = child.workout_id;
  elsif tg_table_name = 'sets' then
    entity_kind := 'set';
    select w.user_id into owner
    from workouts.workout_exercises we
    join workouts.workouts w on w.id = we.workout_id
    where we.id = child.workout_exercise_id;
  else
    raise exception 'unexpected table for track_child_tombstone: %', tg_table_name;
  end if;

  -- The parent is gone (its tombstone covers this row, so an old one is dropped), or it is
  -- a template routine, which has no owner. The owner can no longer be looked up, but RLS
  -- lets only the owner delete, so it is the caller. Without a caller (a server job) the
  -- old tombstone stays, which is harmless: the row it names is deleted.
  if owner is null then
    if tg_op = 'DELETE' then
      delete from workouts.tombstones t
      where t.entity_id = child.id and t.kind = entity_kind and t.user_id = (select auth.uid());
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    insert into workouts.tombstones (entity_id, kind, user_id)
    values (child.id, entity_kind, owner)
    on conflict (user_id, entity_id) do update set deleted_at = now(), kind = excluded.kind;
  elsif entity_kind <> 'workout_exercise' then
    delete from workouts.tombstones t
    where t.entity_id = child.id and t.kind = entity_kind and t.user_id = owner;
  end if;
  return null;
end;
$$;

revoke all on function workouts.write_tombstone() from public, anon, authenticated;
revoke all on function workouts.track_child_tombstone() from public, anon, authenticated;
