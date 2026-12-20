-- workout-service: server-side change time for incremental pull (#178).
-- `updated_at` is written by the phone and can be wrong when its clock is. The
-- server stamps every insert and update itself, so a phone can ask for
-- «everything changed since my last pull» by the server's own clock.

create function workouts.stamp_server_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.server_updated_at := now();
  return new;
end;
$$;

revoke all on function workouts.stamp_server_updated_at() from public, anon, authenticated;

alter table workouts.routines add column server_updated_at timestamptz not null default now();
alter table workouts.routine_exercises add column server_updated_at timestamptz not null default now();
alter table workouts.workouts add column server_updated_at timestamptz not null default now();
alter table workouts.workout_exercises add column server_updated_at timestamptz not null default now();
alter table workouts.sets add column server_updated_at timestamptz not null default now();

create trigger routines_stamp_server_updated_at
  before insert or update on workouts.routines
  for each row execute function workouts.stamp_server_updated_at();
create trigger routine_exercises_stamp_server_updated_at
  before insert or update on workouts.routine_exercises
  for each row execute function workouts.stamp_server_updated_at();
create trigger workouts_stamp_server_updated_at
  before insert or update on workouts.workouts
  for each row execute function workouts.stamp_server_updated_at();
create trigger workout_exercises_stamp_server_updated_at
  before insert or update on workouts.workout_exercises
  for each row execute function workouts.stamp_server_updated_at();
create trigger sets_stamp_server_updated_at
  before insert or update on workouts.sets
  for each row execute function workouts.stamp_server_updated_at();

-- Pull asks per table for rows changed after a time (own rows; RLS does the rest).
create index routines_owner_id_server_updated_at_idx on workouts.routines (owner_id, server_updated_at);
create index routine_exercises_server_updated_at_idx on workouts.routine_exercises (server_updated_at);
create index workouts_user_id_server_updated_at_idx on workouts.workouts (user_id, server_updated_at);
create index workout_exercises_server_updated_at_idx on workouts.workout_exercises (server_updated_at);
create index sets_server_updated_at_idx on workouts.sets (server_updated_at);
create index tombstones_user_id_deleted_at_idx on workouts.tombstones (user_id, deleted_at);
