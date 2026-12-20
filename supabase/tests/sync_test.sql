begin;
select plan(3);

-- #35/#36: the app pushes its outbox as upserts on its own UUIDs. Sending the
-- same rows again (for example after the reply was lost) must not duplicate anything.
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000d1', 'sync@example.com');

set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-0000000000d1", "role": "authenticated"}';


select lives_ok(
  $$
    do $do$
    begin
      for i in 1..2 loop
        insert into workouts.workouts (id, user_id, started_at, ended_at, visibility)
          values ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-0000-0000-0000000000d1',
                  '2026-12-10T17:00:00Z', '2026-12-10T18:00:00Z', 'private')
          on conflict (id) do update set ended_at = excluded.ended_at;
        insert into workouts.workout_exercises (id, workout_id, exercise_id, position)
          values ('00000000-0000-4000-8000-0000000000d3', '00000000-0000-4000-8000-0000000000d2',
                  '10000000-0000-4000-8000-000000000001', 0)
          on conflict (id) do update set position = excluded.position;
        insert into workouts.sets (id, workout_exercise_id, position, weight_kg, reps)
          values ('00000000-0000-4000-8000-0000000000d4', '00000000-0000-4000-8000-0000000000d3', 0, 100, 5),
                 ('00000000-0000-4000-8000-0000000000d5', '00000000-0000-4000-8000-0000000000d3', 1, 100, 5)
          on conflict (id) do update set weight_kg = excluded.weight_kg, reps = excluded.reps;
      end loop;
    end
    $do$
  $$,
  'a user can push the same workout twice with its own ids'
);

reset role;

select is((select count(*)::int from workouts.workouts where id = '00000000-0000-4000-8000-0000000000d2'), 1,
  'the workout exists exactly once');
select is((select count(*)::int from workouts.sets where workout_exercise_id = '00000000-0000-4000-8000-0000000000d3'), 2,
  'the workout has its two sets, no more');

select * from finish();
rollback;
