-- workout-service: an account can be deleted when its own exercises are in use.
--
-- Deleting a user cascades to exercises, routines and workouts. The references from
-- routine_exercises and workout_exercises were checked right after the exercises were
-- deleted, before the cascade reached the rows that use them, so the whole delete failed.
-- Checked at commit instead, those rows are gone too.
--
-- Still no cascade from an exercise: deleting one that is in use fails, now at commit,
-- so workouts and routines never lose an exercise silently.

alter table workouts.routine_exercises
  alter constraint routine_exercises_exercise_id_fkey deferrable initially deferred;
alter table workouts.workout_exercises
  alter constraint workout_exercises_exercise_id_fkey deferrable initially deferred;
