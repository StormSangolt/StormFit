-- Intentionally empty (#433). This migration used to seed Hevy's exercise templates,
-- which are third-party data and are not distributed with the code (see NOTICE).
-- Databases that already ran it keep their rows. New databases get the neutral starter
-- list from 20261220000200_workouts_starter_exercises.sql; a local Hevy list can be
-- loaded with `npm run db:exercise-library` (see docs/OPERATIONS.md).
select 1;
