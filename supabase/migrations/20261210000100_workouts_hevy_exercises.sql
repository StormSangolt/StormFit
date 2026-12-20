-- Library exercises come from Hevy's exercise templates (task 1.4).
-- Use exactly Hevy's exercise types, and store Hevy's template id on each library exercise.

-- Replace the enum (no data yet): Postgres cannot drop enum values in place.
alter type workouts.exercise_type rename to exercise_type_old;
create type workouts.exercise_type as enum (
  'weight_reps',
  'reps_only',
  'bodyweight_weighted',
  'bodyweight_assisted',
  'duration',
  'distance_duration',
  'short_distance_weight',
  'floors_duration',
  'steps_duration'
);
alter table workouts.exercises
  alter column type type workouts.exercise_type
  using (case type::text when 'bodyweight_reps' then 'bodyweight_weighted' else type::text end)::workouts.exercise_type;
drop type workouts.exercise_type_old;

alter table workouts.exercises
  add column hevy_template_id text unique
    check (hevy_template_id is null or length(hevy_template_id) between 1 and 64);

comment on column workouts.exercises.hevy_template_id is
  'Hevy exercise_template_id for library exercises; null for custom exercises.';
