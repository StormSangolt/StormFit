-- workout-service: tombstones for exercises and sets removed from a routine or workout (#64).
-- Without them a row deleted on one phone stays on the others and can be pushed back.

alter table workouts.tombstones
  drop constraint tombstones_kind_check;
alter table workouts.tombstones
  add constraint tombstones_kind_check
  check (kind in ('workout', 'routine', 'body_measurement', 'routine_exercise', 'workout_exercise', 'set'));

-- Writes a tombstone when a child row is deleted, and clears it when the same owner
-- inserts the row again. The owner is found through the parent. When the parent itself
-- is deleted it is already gone when its children cascade, so no owner is found and
-- nothing is written: the parent's own tombstone covers them. Same for a deleted account.
--
-- A workout exercise keeps its tombstone when it is inserted again: its sets were deleted
-- with it, and a phone that sent only the exercise must see that to send its sets too.
-- Pull never deletes a row that is in the same answer as its tombstone.
create function workouts.track_child_tombstone()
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
  -- a template routine, which has no owner.
  if owner is null then
    if tg_op = 'DELETE' then
      delete from workouts.tombstones t where t.entity_id = child.id and t.kind = entity_kind;
    end if;
    return null;
  end if;

  if tg_op = 'DELETE' then
    insert into workouts.tombstones (entity_id, kind, user_id)
    values (child.id, entity_kind, owner)
    on conflict (entity_id) do update set deleted_at = now(), kind = excluded.kind, user_id = excluded.user_id;
  elsif entity_kind <> 'workout_exercise' then
    delete from workouts.tombstones t
    where t.entity_id = child.id and t.kind = entity_kind and t.user_id = owner;
  end if;
  return null;
end;
$$;

revoke all on function workouts.track_child_tombstone() from public, anon, authenticated;

create trigger routine_exercises_track_tombstone
  after insert or delete on workouts.routine_exercises
  for each row execute function workouts.track_child_tombstone();
create trigger workout_exercises_track_tombstone
  after insert or delete on workouts.workout_exercises
  for each row execute function workouts.track_child_tombstone();
create trigger sets_track_tombstone
  after insert or delete on workouts.sets
  for each row execute function workouts.track_child_tombstone();
