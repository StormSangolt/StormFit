-- workout-service: idempotent server-side publishing of workout.completed.v1 (#37).
--
-- The app pushes workouts, workout_exercises and sets in separate requests
-- (parents first). Publishing on a workouts.workouts trigger would therefore
-- fire before exercises and sets arrive for offline workouts. Instead, the
-- client calls workouts.publish_workouts_completed(uuid[]) once all rows for a
-- finished workout are synced. The server marks completed_published_at
-- atomically so repeated or concurrent calls publish at most once.

alter table workouts.workouts
  add column completed_published_at timestamptz;

-- Clients cannot forge or reset completed_published_at via PostgREST upserts.
create function workouts.guard_completed_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.completed_published_at := null;
    else
      new.completed_published_at := old.completed_published_at;
    end if;
  end if;
  return new;
end;
$$;

revoke all on function workouts.guard_completed_published_at() from public, anon, authenticated;

create trigger workouts_guard_completed_published_at
  before insert or update on workouts.workouts
  for each row execute function workouts.guard_completed_published_at();

-- Publishes workout.completed.v1 for each owned, finished, not-yet-published
-- workout in p_workout_ids. Returns the number of newly published workouts.
create function workouts.publish_workouts_completed(p_workout_ids uuid[])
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
              -- Same rule as the app (#293): assistance weight on assisted exercises is not volume.
              when s.completed_at is not null
                and s.set_kind <> 'warmup'
                and e.type <> 'bodyweight_assisted'
                and s.weight_kg is not null
                and s.reps is not null
              then s.weight_kg * s.reps
              else 0
            end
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

revoke all on function workouts.publish_workouts_completed(uuid[]) from public, anon;
grant execute on function workouts.publish_workouts_completed(uuid[]) to authenticated;
