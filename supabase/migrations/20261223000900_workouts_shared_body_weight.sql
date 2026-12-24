-- workout-service: body weight counts in the volume of workout.completed.v1, but vaguely (#259).
--
-- The app counts body weight as load on bodyweight exercises (#59). Followers see the volume, so with
-- the exact weight a session of pull-ups would show what the user weighs. The event therefore uses a
-- weight that is rounded to the nearest 10 kg and then moved by a random amount of up to 5 kg.
-- The rounding matters most: random numbers alone average out over many workouts, and the average
-- here is only the rounded weight.

-- The body weight to share for a workout, or null when none is logged: the last one logged before the
-- workout ended, otherwise the first one after. Not meant to be exact, so the phone's time zone is ignored.
create function workouts.shared_body_weight_kg(p_user_id uuid, p_at timestamptz)
returns numeric
language sql
volatile
set search_path = ''
as $$
  select greatest(round(bm.weight_kg, -1), 10) + round((random() * 10 - 5)::numeric, 1)
  from workouts.body_measurements bm
  where bm.user_id = p_user_id and bm.weight_kg is not null
  order by
    bm.measured_at <= p_at desc,
    case when bm.measured_at <= p_at then p_at - bm.measured_at else bm.measured_at - p_at end,
    bm.updated_at desc,
    bm.id desc
  limit 1;
$$;

-- Only the publish function below uses it. A user who could call it for others would learn their weight.
revoke all on function workouts.shared_body_weight_kg(uuid, timestamptz) from public, anon, authenticated;

-- As before (#37), except for the volume.
create or replace function workouts.publish_workouts_completed(p_workout_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_workout record;
  v_exercises jsonb;
  v_total_sets integer;
  v_total_volume_kg numeric;
  v_body_kg numeric;
  v_published integer := 0;
begin
  if v_uid is null or p_workout_ids is null or cardinality(p_workout_ids) = 0 then
    return 0;
  end if;

  for v_workout in
    update workouts.workouts w
       set completed_published_at = now()
     where w.id = any(p_workout_ids)
       and w.user_id = v_uid
       and w.ended_at is not null
       and w.completed_published_at is null
    returning
      w.id,
      w.user_id,
      w.routine_id,
      w.started_at,
      w.ended_at,
      w.notes,
      w.visibility
  loop
    v_body_kg := workouts.shared_body_weight_kg(v_workout.user_id, v_workout.ended_at);

    select
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'exerciseId', ex.exercise_id,
            'name', ex.name,
            'sets', ex.working_sets
          )
          order by ex.position, ex.workout_exercise_id
        ),
        '[]'::jsonb
      ),
      coalesce(sum(ex.working_sets), 0)::integer,
      round(coalesce(sum(ex.volume_kg), 0)::numeric, 2)
    into v_exercises, v_total_sets, v_total_volume_kg
    from (
      select
        we.id as workout_exercise_id,
        we.position,
        we.exercise_id,
        e.name,
        count(s.id) filter (
          where s.completed_at is not null and s.set_kind <> 'warmup'
        )::integer as working_sets,
        coalesce(
          sum(
            case
              when s.completed_at is null or s.set_kind = 'warmup' or s.reps is null then 0
              -- Same rule as loadKg in the app (lib/setRules.ts), but with the vague body weight.
              when e.type = 'bodyweight_assisted' then greatest(v_body_kg - coalesce(s.weight_kg, 0), 0)
              when e.type = 'bodyweight_weighted' and v_body_kg is not null
                then v_body_kg + greatest(coalesce(s.weight_kg, 0), 0)
              else s.weight_kg
            end * s.reps
          ),
          0
        ) as volume_kg
      from workouts.workout_exercises we
      join workouts.exercises e on e.id = we.exercise_id
      left join workouts.sets s on s.workout_exercise_id = we.id
      where we.workout_id = v_workout.id
      group by we.id, we.position, we.exercise_id, e.name
    ) ex;

    perform events.publish(
      'workout.completed.v1',
      jsonb_build_object(
        'workoutId', v_workout.id,
        'userId', v_workout.user_id,
        'routineId', v_workout.routine_id,
        'startedAt', v_workout.started_at,
        'endedAt', v_workout.ended_at,
        'notes', v_workout.notes,
        'visibility', v_workout.visibility,
        'summary', jsonb_build_object(
          'totalSets', v_total_sets,
          'totalVolumeKg', v_total_volume_kg,
          'exercises', v_exercises
        )
      )
    );

    v_published := v_published + 1;
  end loop;

  return v_published;
end;
$$;
