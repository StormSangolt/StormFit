-- workout-service: the user's own exercises now sync (#26), so they need the
-- server's change time for incremental pull, like the other synced tables.

alter table workouts.exercises add column server_updated_at timestamptz not null default now();

create trigger exercises_stamp_server_updated_at
  before insert or update on workouts.exercises
  for each row execute function workouts.stamp_server_updated_at();

create index exercises_owner_id_server_updated_at_idx on workouts.exercises (owner_id, server_updated_at);
