-- hevy-sync: owns Hevy key references, sync jobs and the exercise mapping.
-- Server-only: the schema is not exposed to the API and the app has no grants.
-- The Hevy API key itself is stored in Supabase Vault; we only keep its id.

create schema hevy;
revoke all on schema hevy from public, anon, authenticated;
grant usage on schema hevy to service_role;

create table hevy.links (
  user_id uuid primary key references auth.users (id) on delete cascade,
  vault_secret_id uuid not null,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per workout: the primary key is what makes publishing idempotent.
-- No foreign key to workouts.workouts on purpose (no cross-schema coupling).
create table hevy.sync_jobs (
  workout_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'succeeded', 'failed', 'skipped')),
  hevy_workout_id text,
  attempts integer not null default 0 check (attempts >= 0),
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sync_jobs_user_id_idx on hevy.sync_jobs (user_id);

-- Our exercise id -> Hevy exercise_template_id.
create table hevy.exercise_mappings (
  exercise_id uuid primary key,
  hevy_exercise_template_id text not null,
  created_at timestamptz not null default now()
);

create table hevy.processed_events (
  event_id uuid primary key,
  processed_at timestamptz not null default now()
);

grant all on all tables in schema hevy to service_role;

alter table hevy.links enable row level security;
alter table hevy.sync_jobs enable row level security;
alter table hevy.exercise_mappings enable row level security;
alter table hevy.processed_events enable row level security;
-- No policies: only service_role (which bypasses RLS) can use these tables.
