-- #24: optional workout title saved from the finish summary screen.
alter table workouts.workouts
  add column if not exists title text check (title is null or length(title) <= 200);
