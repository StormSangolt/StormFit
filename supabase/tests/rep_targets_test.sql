begin;
select plan(7);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c1', 'c@example.com');
insert into workouts.exercises (id, name, type) values ('00000000-0000-4000-8000-0000000000e1', 'Bench Press', 'weight_reps');
insert into workouts.routines (id, owner_id, name) values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-0000000000c1', 'Push');
insert into workouts.workouts (id, user_id, started_at)
  values ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-0000000000c1', '2026-12-10T17:00:00Z');

select lives_ok(
  $$
    insert into workouts.routine_exercises (routine_id, exercise_id, position, target_sets, target_reps_min, target_reps_max)
    values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e1', 0, 3, 6, 8)
  $$,
  'a routine exercise accepts a rep target of 6–8'
);

select lives_ok(
  $$
    insert into workouts.routine_exercises (routine_id, exercise_id, position, target_sets)
    values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e1', 1, 3)
  $$,
  'a routine exercise works without a rep target'
);

select throws_ok(
  $$
    insert into workouts.routine_exercises (routine_id, exercise_id, position, target_sets, target_reps_min, target_reps_max)
    values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e1', 2, 3, 8, 6)
  $$,
  '23514',
  null,
  'a rep target must go from lowest to highest'
);

select throws_ok(
  $$
    insert into workouts.routine_exercises (routine_id, exercise_id, position, target_sets, target_reps_min)
    values ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000e1', 3, 3, 6)
  $$,
  '23514',
  null,
  'a rep target needs both ends'
);

select lives_ok(
  $$
    insert into workouts.workout_exercises (id, workout_id, exercise_id, position, target_sets, target_reps_min, target_reps_max)
    values ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000e1', 0, 3, 6, 8)
  $$,
  'a workout exercise keeps the routine''s target'
);

select lives_ok(
  $$
    insert into workouts.workout_exercises (id, workout_id, exercise_id, position)
    values ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000e1', 1)
  $$,
  'a workout exercise works without a target'
);

select throws_ok(
  $$
    insert into workouts.workout_exercises (id, workout_id, exercise_id, position, target_sets, target_reps_min)
    values ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000e1', 2, 3, 6)
  $$,
  '23514',
  null,
  'a workout target is all or nothing'
);

select * from finish();
rollback;
