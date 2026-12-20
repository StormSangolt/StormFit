-- workout-service: rest time is per user and exercise, the same in every routine.
-- Routines never override it, and nothing writes this column, so it goes.
alter table workouts.routine_exercises drop column rest_sec_override;
