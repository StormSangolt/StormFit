-- workout-service: which ready-made day a routine was copied from (#75).
-- An id from the app's bundled programs (e.g. `push`), so no foreign key. Null for the
-- user's own routines and for copies made before this column. Covered by the existing
-- grants and row level security on workouts.routines.
alter table workouts.routines
  add column template_day_id text check (length(template_day_id) between 1 and 100);
