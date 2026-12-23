-- workout-service: workouts and routines may only use shared exercises and the user's own (#233).
--
-- The policies checked who owns the workout or routine, but not who owns the exercise. A row
-- naming another user's custom exercise stopped that user's account from being deleted.
--
-- Only what may be written changes. Reading and deleting stay as before, so a row stored
-- earlier can still be pulled and removed by its owner.

alter policy "routine_exercises: write own routines"
  on workouts.routine_exercises
  with check (
    exists (
      select 1 from workouts.routines r
      where r.id = routine_exercises.routine_id and r.owner_id = (select auth.uid())
    )
    and exists (
      select 1 from workouts.exercises e
      where e.id = routine_exercises.exercise_id and (not e.is_custom or e.owner_id = (select auth.uid()))
    )
  );

alter policy "workout_exercises: owner"
  on workouts.workout_exercises
  with check (
    exists (
      select 1 from workouts.workouts w
      where w.id = workout_exercises.workout_id and w.user_id = (select auth.uid())
    )
    and exists (
      select 1 from workouts.exercises e
      where e.id = workout_exercises.exercise_id and (not e.is_custom or e.owner_id = (select auth.uid()))
    )
  );
