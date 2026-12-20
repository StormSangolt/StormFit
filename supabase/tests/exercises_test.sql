begin;
select plan(4);

-- Task 1.4: library exercises carry Hevy's template id and Hevy's set types.
select lives_ok(
  $$
    insert into workouts.exercises (id, hevy_template_id, name, type)
    values ('00000000-0000-4000-8000-0000000000f1', 'TEST0001', 'Test Press', 'weight_reps'),
           ('00000000-0000-4000-8000-0000000000f2', 'TEST0002', 'Test Jump', 'reps_only')
  $$,
  'library exercises accept a Hevy template id and Hevy exercise types'
);

select throws_ok(
  $$
    insert into workouts.exercises (id, hevy_template_id, name, type)
    values ('00000000-0000-4000-8000-0000000000ff', 'starter-001', 'Duplicate', 'weight_reps')
  $$,
  '23505',
  null,
  'a Hevy template id can only be used once'
);

-- #35, #433: the server has the app's starter exercises, with the app's UUIDs, so synced workouts can reference them.
select is(
  (select hevy_template_id from workouts.exercises where id = '10000000-0000-4000-8000-000000000001'),
  'starter-001',
  'the starter exercise Bench Press (Barbell) exists with the same UUID as in the app'
);

select is(
  enum_range(null::workouts.exercise_type)::text[],
  array['weight_reps', 'reps_only', 'bodyweight_weighted', 'bodyweight_assisted', 'duration',
        'distance_duration', 'short_distance_weight', 'floors_duration', 'steps_duration'],
  'exercise types match Hevy'
);

select * from finish();
rollback;
