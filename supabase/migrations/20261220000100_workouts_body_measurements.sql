-- workout-service: body measurements (#136).
-- Stores bodyweight and optional body-composition / circumference metrics
-- matching Hevy's measurements export (empty/unmeasured fields are null, never 0).
-- Client-generated UUIDs so offline writes sync idempotently via upsert on id.

create table workouts.body_measurements (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  measured_at timestamptz not null,
  weight_kg numeric(6, 2) check (weight_kg > 0 and weight_kg <= 500),
  fat_percent numeric(5, 2) check (fat_percent > 0 and fat_percent <= 100),
  neck_cm numeric(5, 2) check (neck_cm > 0 and neck_cm <= 300),
  shoulder_cm numeric(5, 2) check (shoulder_cm > 0 and shoulder_cm <= 300),
  chest_cm numeric(5, 2) check (chest_cm > 0 and chest_cm <= 300),
  left_bicep_cm numeric(5, 2) check (left_bicep_cm > 0 and left_bicep_cm <= 300),
  right_bicep_cm numeric(5, 2) check (right_bicep_cm > 0 and right_bicep_cm <= 300),
  left_forearm_cm numeric(5, 2) check (left_forearm_cm > 0 and left_forearm_cm <= 300),
  right_forearm_cm numeric(5, 2) check (right_forearm_cm > 0 and right_forearm_cm <= 300),
  abdomen_cm numeric(5, 2) check (abdomen_cm > 0 and abdomen_cm <= 300),
  waist_cm numeric(5, 2) check (waist_cm > 0 and waist_cm <= 300),
  hips_cm numeric(5, 2) check (hips_cm > 0 and hips_cm <= 300),
  left_thigh_cm numeric(5, 2) check (left_thigh_cm > 0 and left_thigh_cm <= 300),
  right_thigh_cm numeric(5, 2) check (right_thigh_cm > 0 and right_thigh_cm <= 300),
  left_calf_cm numeric(5, 2) check (left_calf_cm > 0 and left_calf_cm <= 300),
  right_calf_cm numeric(5, 2) check (right_calf_cm > 0 and right_calf_cm <= 300),
  updated_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  constraint body_measurements_has_value check (
    num_nonnulls(
      weight_kg, fat_percent,
      neck_cm, shoulder_cm, chest_cm,
      left_bicep_cm, right_bicep_cm, left_forearm_cm, right_forearm_cm,
      abdomen_cm, waist_cm, hips_cm,
      left_thigh_cm, right_thigh_cm, left_calf_cm, right_calf_cm
    ) > 0
  )
);

create index body_measurements_user_id_measured_at_idx
  on workouts.body_measurements (user_id, measured_at desc);
create index body_measurements_user_id_server_updated_at_idx
  on workouts.body_measurements (user_id, server_updated_at);

-- Grants & Row Level Security -------------------------------------------------

grant select, insert, update, delete on workouts.body_measurements to authenticated;
grant all on workouts.body_measurements to service_role;

alter table workouts.body_measurements enable row level security;

create policy "body_measurements: owner"
  on workouts.body_measurements for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Server change time for incremental pull (#178) ------------------------------

create trigger body_measurements_stamp_server_updated_at
  before insert or update on workouts.body_measurements
  for each row execute function workouts.stamp_server_updated_at();

-- Tombstones for deleted body measurements (#173) -----------------------------

alter table workouts.tombstones
  drop constraint tombstones_kind_check;
alter table workouts.tombstones
  add constraint tombstones_kind_check
  check (kind in ('workout', 'routine', 'body_measurement'));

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
  on conflict (entity_id) do update set deleted_at = now(), kind = excluded.kind, user_id = excluded.user_id;
  return old;
end;
$$;

create or replace function workouts.clear_tombstone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'workouts' then
    delete from workouts.tombstones
    where entity_id = new.id and kind = 'workout' and user_id = new.user_id;
  elsif tg_table_name = 'routines' then
    delete from workouts.tombstones
    where entity_id = new.id and kind = 'routine' and user_id = new.owner_id;
  elsif tg_table_name = 'body_measurements' then
    delete from workouts.tombstones
    where entity_id = new.id and kind = 'body_measurement' and user_id = new.user_id;
  else
    raise exception 'unexpected table for clear_tombstone: %', tg_table_name;
  end if;
  return new;
end;
$$;

revoke all on function workouts.write_tombstone() from public, anon, authenticated;
revoke all on function workouts.clear_tombstone() from public, anon, authenticated;

create trigger body_measurements_write_tombstone
  after delete on workouts.body_measurements
  for each row execute function workouts.write_tombstone();
create trigger body_measurements_clear_tombstone
  after insert on workouts.body_measurements
  for each row execute function workouts.clear_tombstone();
