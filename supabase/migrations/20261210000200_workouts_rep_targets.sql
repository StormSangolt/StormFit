-- workout-service: optional rep target per routine exercise (e.g. 3 × 6–8 reps),
-- copied to the workout's exercise when a workout starts from the routine.
-- Both ends null means no target; one exact number is stored as min = max.
-- num_nulls makes the checks all-or-nothing (a bare BETWEEN on null passes a check).

alter table workouts.routine_exercises
  add column target_reps_min integer,
  add column target_reps_max integer,
  add constraint routine_exercises_rep_target check (
    num_nulls(target_reps_min, target_reps_max) = 2
    or (
      num_nulls(target_reps_min, target_reps_max) = 0
      and target_reps_min between 1 and 100
      and target_reps_max between target_reps_min and 100
    )
  );

alter table workouts.workout_exercises
  add column target_sets integer,
  add column target_reps_min integer,
  add column target_reps_max integer,
  add constraint workout_exercises_target check (
    num_nulls(target_sets, target_reps_min, target_reps_max) = 3
    or (
      num_nulls(target_sets, target_reps_min, target_reps_max) = 0
      and target_sets between 1 and 50
      and target_reps_min between 1 and 100
      and target_reps_max between target_reps_min and 100
    )
  );
