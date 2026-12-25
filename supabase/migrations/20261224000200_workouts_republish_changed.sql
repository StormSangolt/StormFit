-- workout-service: publish workout.completed.v1 again when a published workout has changed (#12).
--
-- The event was sent once per workout, so followers kept seeing a workout that was made private or
-- corrected afterwards. The shape of the event is the same; consumers keep the newest one.

-- completed_published_at is now the time of the last event, and this is what that event was about.
-- Null for workouts published before this migration: what they were published with is not known, so
-- the next time the app asks for one of them, it is published again.
alter table workouts.workouts
  add column completed_published_content text;

comment on column workouts.workouts.completed_published_content is
  'Fingerprint of the workout as last published. Written only by workouts.publish_workout_completed.';

-- As before (#37), and the new column is guarded the same way.
create or replace function workouts.guard_completed_published_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.completed_published_at := null;
      new.completed_published_content := null;
    else
      new.completed_published_at := old.completed_published_at;
      new.completed_published_content := old.completed_published_content;
    end if;
  end if;
  return new;
end;
$$;

-- What a new event would tell others that the last one did not. Left out on purpose:
-- - body weight, which is random in the event, and exercise names, which are not part of the workout;
-- - the routine, since deleting one would publish every workout made from it.
create function workouts.completed_content(p_workout_id uuid)
returns text
language sql
stable
set search_path = ''
as $$
  select md5(jsonb_build_array(
    extract(epoch from w.started_at),
    extract(epoch from w.ended_at),
    w.notes,
    w.visibility,
    (
      select jsonb_agg(jsonb_build_array(we.exercise_id, done.sets) order by we.position, we.id)
      from workouts.workout_exercises we
      cross join lateral (
        select jsonb_agg(jsonb_build_array(s.weight_kg, s.reps) order by s.weight_kg, s.reps) as sets
        from workouts.sets s
        where s.workout_exercise_id = we.id and s.completed_at is not null and s.set_kind <> 'warmup'
      ) done
      where we.workout_id = w.id
    )
  )::text)
  from workouts.workouts w
  where w.id = p_workout_id;
$$;

revoke all on function workouts.completed_content(uuid) from public, anon, authenticated;

-- Publishes one finished workout if it is new or has changed since the last event.
-- Returns true when an event was sent. The caller checks who owns the workout.
create function workouts.publish_workout_completed(p_workout_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_workout workouts.workouts;
  v_content text;
  v_body_kg numeric;
  v_exercises jsonb;
  v_total_sets integer;
  v_total_volume_kg numeric;
begin
  -- Locked, so two calls at once cannot both send the same change. An event gets the time its
  -- transaction started, and the newest wins: a call that waited here while a later one published
  -- would send an event nobody uses.
  select * into v_workout
  from workouts.workouts w
  where w.id = p_workout_id
    and w.ended_at is not null
    and (w.completed_published_at is null or w.completed_published_at <= now())
  for update;
  if not found then
    return false;
  end if;

  v_content := workouts.completed_content(v_workout.id);
  if v_workout.completed_published_at is not null
    and v_workout.completed_published_content is not distinct from v_content then
    return false;
  end if;

  update workouts.workouts w
     set completed_published_at = now(),
         completed_published_content = v_content
   where w.id = v_workout.id;

  v_body_kg := workouts.shared_body_weight_kg(v_workout.user_id, v_workout.ended_at);

  -- The summary is the same as in 20261223000900.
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

  return true;
end;
$$;

revoke all on function workouts.publish_workout_completed(uuid) from public, anon, authenticated;

-- Publishes the caller's finished workouts among p_workout_ids that are new or changed, and returns
-- how many. The app calls it when all rows of a workout have synced. Grants are as before.
create or replace function workouts.publish_workouts_completed(p_workout_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workout_id uuid;
  v_published integer := 0;
begin
  for v_workout_id in
    select w.id
    from workouts.workouts w
    where w.id = any(p_workout_ids) and w.user_id = auth.uid() and w.ended_at is not null
    order by w.id -- the same order in every call, so two calls never wait for each other
  loop
    if workouts.publish_workout_completed(v_workout_id) then
      v_published := v_published + 1;
    end if;
  end loop;

  return v_published;
end;
$$;

-- A published workout that is made private is published right away. The app's own call waits for
-- every row of the workout, and one refused set would keep it visible to followers.
create function workouts.publish_workout_hidden()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform workouts.publish_workout_completed(new.id);
  return null;
end;
$$;

revoke all on function workouts.publish_workout_hidden() from public, anon, authenticated;

create trigger workouts_publish_hidden
  after update of visibility on workouts.workouts
  for each row
  when (old.visibility <> 'private' and new.visibility = 'private' and new.completed_published_at is not null)
  execute function workouts.publish_workout_hidden();
