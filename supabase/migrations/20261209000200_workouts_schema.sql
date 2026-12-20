-- workout-service: owns exercises, routines, workouts and sets.
-- Nobody else reads or writes this schema. Other services learn about
-- workouts through events (workout.completed.v1, workout.deleted.v1).

create schema workouts;
grant usage on schema workouts to authenticated, service_role;

create type workouts.exercise_type as enum ('weight_reps', 'bodyweight_reps', 'duration', 'distance_duration');
-- warmup and drop are reserved for later; only normal is used in the MVP.
create type workouts.set_kind as enum ('normal', 'warmup', 'drop');
create type workouts.visibility as enum ('public', 'followers', 'private');

-- Exercises: the shared library (owner_id null) plus each user's custom ones.
create table workouts.exercises (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  type workouts.exercise_type not null,
  primary_muscles text[] not null default '{}',
  secondary_muscles text[] not null default '{}',
  equipment text,
  image_urls text[] not null default '{}',
  default_rest_sec integer not null default 90 check (default_rest_sec between 0 and 3600),
  is_custom boolean not null default false,
  owner_id uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exercises_owner_matches_custom check (is_custom = (owner_id is not null))
);
create index exercises_owner_id_idx on workouts.exercises (owner_id);

-- Localized names; English in exercises.name is the fallback.
create table workouts.exercise_translations (
  exercise_id uuid not null references workouts.exercises (id) on delete cascade,
  locale text not null check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  name text not null,
  instructions text,
  primary key (exercise_id, locale)
);

-- Routines: user plans, plus built-in templates (is_template, owner_id null).
create table workouts.routines (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references auth.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 200),
  is_template boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint routines_owner_or_template check (owner_id is not null or is_template)
);
create index routines_owner_id_idx on workouts.routines (owner_id);

create table workouts.routine_exercises (
  id uuid primary key default gen_random_uuid(),
  routine_id uuid not null references workouts.routines (id) on delete cascade,
  exercise_id uuid not null references workouts.exercises (id),
  position integer not null check (position >= 0),
  target_sets integer not null default 3 check (target_sets between 1 and 50),
  rest_sec_override integer check (rest_sec_override between 0 and 3600),
  updated_at timestamptz not null default now()
);
create index routine_exercises_routine_id_idx on workouts.routine_exercises (routine_id);
create index routine_exercises_exercise_id_idx on workouts.routine_exercises (exercise_id);

-- Workouts. ids are generated on the client so offline writes sync idempotently.
create table workouts.workouts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  routine_id uuid references workouts.routines (id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz,
  notes text,
  visibility workouts.visibility not null default 'followers',
  updated_at timestamptz not null default now(),
  constraint workouts_ended_after_started check (ended_at is null or ended_at >= started_at)
);
create index workouts_user_id_started_at_idx on workouts.workouts (user_id, started_at desc);
create index workouts_routine_id_idx on workouts.workouts (routine_id);

create table workouts.workout_exercises (
  id uuid primary key,
  workout_id uuid not null references workouts.workouts (id) on delete cascade,
  exercise_id uuid not null references workouts.exercises (id),
  position integer not null check (position >= 0),
  notes text,
  updated_at timestamptz not null default now()
);
create index workout_exercises_workout_id_idx on workouts.workout_exercises (workout_id);
create index workout_exercises_exercise_id_idx on workouts.workout_exercises (exercise_id);

create table workouts.sets (
  id uuid primary key,
  workout_exercise_id uuid not null references workouts.workout_exercises (id) on delete cascade,
  position integer not null check (position >= 0),
  set_kind workouts.set_kind not null default 'normal',
  weight_kg numeric(6, 2) check (weight_kg >= 0),
  reps integer check (reps >= 0),
  duration_s integer check (duration_s >= 0),
  distance_m numeric(9, 2) check (distance_m >= 0),
  completed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index sets_workout_exercise_id_idx on workouts.sets (workout_exercise_id);

-- Grants (custom schemas get no default privileges in Supabase).
grant select on all tables in schema workouts to authenticated;
grant insert, update, delete on
  workouts.exercises, workouts.routines, workouts.routine_exercises,
  workouts.workouts, workouts.workout_exercises, workouts.sets
  to authenticated;
grant all on all tables in schema workouts to service_role;

-- Row Level Security --------------------------------------------------------

alter table workouts.exercises enable row level security;
alter table workouts.exercise_translations enable row level security;
alter table workouts.routines enable row level security;
alter table workouts.routine_exercises enable row level security;
alter table workouts.workouts enable row level security;
alter table workouts.workout_exercises enable row level security;
alter table workouts.sets enable row level security;

-- exercises: library is readable by everyone signed in; custom ones by owner.
create policy "exercises: read library and own"
  on workouts.exercises for select to authenticated
  using (not is_custom or owner_id = (select auth.uid()));
create policy "exercises: create own custom"
  on workouts.exercises for insert to authenticated
  with check (is_custom and owner_id = (select auth.uid()));
create policy "exercises: update own custom"
  on workouts.exercises for update to authenticated
  using (is_custom and owner_id = (select auth.uid()))
  with check (is_custom and owner_id = (select auth.uid()));
create policy "exercises: delete own custom"
  on workouts.exercises for delete to authenticated
  using (is_custom and owner_id = (select auth.uid()));

create policy "exercise_translations: read for visible exercises"
  on workouts.exercise_translations for select to authenticated
  using (exists (
    select 1 from workouts.exercises e
    where e.id = exercise_id and (not e.is_custom or e.owner_id = (select auth.uid()))
  ));

-- routines: templates are readable by all; own routines are fully editable.
create policy "routines: read templates and own"
  on workouts.routines for select to authenticated
  using ((is_template and owner_id is null) or owner_id = (select auth.uid()));
create policy "routines: create own"
  on workouts.routines for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "routines: update own"
  on workouts.routines for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
create policy "routines: delete own"
  on workouts.routines for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "routine_exercises: read visible routines"
  on workouts.routine_exercises for select to authenticated
  using (exists (
    select 1 from workouts.routines r
    where r.id = routine_id and ((r.is_template and r.owner_id is null) or r.owner_id = (select auth.uid()))
  ));
create policy "routine_exercises: write own routines"
  on workouts.routine_exercises for all to authenticated
  using (exists (select 1 from workouts.routines r where r.id = routine_id and r.owner_id = (select auth.uid())))
  with check (exists (select 1 from workouts.routines r where r.id = routine_id and r.owner_id = (select auth.uid())));

-- workouts and children: owner only. The social feed uses its own read model.
create policy "workouts: owner"
  on workouts.workouts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "workout_exercises: owner"
  on workouts.workout_exercises for all to authenticated
  using (exists (select 1 from workouts.workouts w where w.id = workout_id and w.user_id = (select auth.uid())))
  with check (exists (select 1 from workouts.workouts w where w.id = workout_id and w.user_id = (select auth.uid())));

create policy "sets: owner"
  on workouts.sets for all to authenticated
  using (exists (
    select 1 from workouts.workout_exercises we
    join workouts.workouts w on w.id = we.workout_id
    where we.id = workout_exercise_id and w.user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from workouts.workout_exercises we
    join workouts.workouts w on w.id = we.workout_id
    where we.id = workout_exercise_id and w.user_id = (select auth.uid())
  ));
