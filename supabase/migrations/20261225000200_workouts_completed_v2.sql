-- workout-service: publish the sets of a workout in workout.completed.v2 (#270).
--
-- v1 keeps its shape and now goes to hevy-sync only, exactly when it did before. v2 is v1 with the
-- sets, and goes to social-service instead of v1, so the feed gets each change once.

-- Waits for publishes under way and holds back new ones until the routing and the functions below
-- have changed together. Otherwise a v1 could be sent after social stopped listening to it.
do $$ begin lock table workouts.workouts in access exclusive mode; end $$;

insert into events.subscriptions (event_name, queue_name) values ('workout.completed.v2', 'social_workout_events');
delete from events.subscriptions where event_name = 'workout.completed.v1' and queue_name = 'social_workout_events';

-- Apart from completed_published_content, which still decides when v1 is sent: a changed warm-up
-- must reach the feed, but not give hevy-sync an event it did not get before.
alter table workouts.workouts add column completed_published_sets text;

comment on column workouts.workouts.completed_published_sets is
  'Fingerprint of the sets as last published in workout.completed.v2. Null when they never were. Written only by workout-service.';
comment on column workouts.workouts.completed_published_content is
  'Fingerprint of the workout as last published in workout.completed.v1. Written only by workouts.publish_workout_completed.';

-- As before (#12), and the new column is guarded the same way.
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
      new.completed_published_sets := null;
    else
      new.completed_published_at := old.completed_published_at;
      new.completed_published_content := old.completed_published_content;
      new.completed_published_sets := old.completed_published_sets;
    end if;
  end if;
  return new;
end;
$$;

-- The exercises of a workout with their ticked sets, warm-ups included. Sets that were not ticked,
-- exercises without a ticked set, and notes on exercises are nobody else's business.
create function workouts.completed_exercises(p_workout_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object('exerciseId', we.exercise_id, 'name', e.name, 'type', e.type, 'sets', done.sets)
      order by we.position, we.id
    ),
    '[]'::jsonb
  )
  from workouts.workout_exercises we
  join workouts.exercises e on e.id = we.exercise_id
  cross join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'kind', s.set_kind,
        'weightKg', s.weight_kg,
        'reps', s.reps,
        'durationS', s.duration_s,
        'distanceM', s.distance_m
      )
      order by s.position, s.id
    ) as sets
    from workouts.sets s
    where s.workout_exercise_id = we.id and s.completed_at is not null
  ) done
  where we.workout_id = p_workout_id and done.sets is not null;
$$;

-- Fingerprint of what completed_exercises returned. A new name on an exercise is not a changed workout.
create function workouts.completed_sets_content(p_exercises jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select md5(coalesce(jsonb_agg(x.exercise - 'name' order by x.position), '[]'::jsonb)::text)
  from jsonb_array_elements(p_exercises) with ordinality as x (exercise, position);
$$;

-- The payload of workout.completed.v1. The volume differs a little from call to call (#259).
-- The summary is the same as in 20261223000900.
create function workouts.completed_payload(p_workout workouts.workouts)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_body_kg numeric := workouts.shared_body_weight_kg(p_workout.user_id, p_workout.ended_at);
  v_exercises jsonb;
  v_total_sets integer;
  v_total_volume_kg numeric;
begin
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
    where we.workout_id = p_workout.id
    group by we.id, we.position, we.exercise_id, e.name
  ) ex;

  return jsonb_build_object(
    'workoutId', p_workout.id,
    'userId', p_workout.user_id,
    'routineId', p_workout.routine_id,
    'startedAt', p_workout.started_at,
    'endedAt', p_workout.ended_at,
    'notes', p_workout.notes,
    'visibility', p_workout.visibility,
    'summary', jsonb_build_object(
      'totalSets', v_total_sets,
      'totalVolumeKg', v_total_volume_kg,
      'exercises', v_exercises
    )
  );
end;
$$;

-- Publishes one finished workout if it is new or has changed since the last event: v1 when it did
-- before, and v2 then and also when only the sets differ.
-- Returns true when an event was sent. The caller checks who owns the workout.
create or replace function workouts.publish_workout_completed(p_workout_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_workout workouts.workouts;
  v_content text;
  v_exercises jsonb;
  v_sets text;
  v_send_v1 boolean;
  v_payload jsonb;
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
  v_exercises := workouts.completed_exercises(v_workout.id);
  v_sets := workouts.completed_sets_content(v_exercises);
  v_send_v1 := v_workout.completed_published_at is null
    or v_workout.completed_published_content is distinct from v_content;
  if not v_send_v1 and v_workout.completed_published_sets is not distinct from v_sets then
    return false;
  end if;

  update workouts.workouts w
     set completed_published_at = now(),
         completed_published_content = v_content,
         completed_published_sets = v_sets
   where w.id = v_workout.id;

  v_payload := workouts.completed_payload(v_workout);
  if v_send_v1 then
    perform events.publish('workout.completed.v1', v_payload);
  end if;
  perform events.publish('workout.completed.v2', v_payload || jsonb_build_object('exercises', v_exercises));

  return true;
end;
$$;

-- For workouts published before v2: sends the sets of those that never had them published, and
-- returns how many. Only v2 is sent, so hevy-sync gets nothing. The event has the visibility the
-- workout has now, so a private one stays private.
-- A workout with changes that are not published yet is left out: its rows may still be on their way,
-- and the app's own call sends everything.
create function workouts.publish_missing_sets()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_workout workouts.workouts;
  v_exercises jsonb;
  v_published integer := 0;
begin
  for v_workout in
    select *
    from workouts.workouts w
    where w.ended_at is not null
      and w.completed_published_at <= now()
      and w.completed_published_sets is null
      and (w.completed_published_content is null or w.completed_published_content = workouts.completed_content(w.id))
    order by w.id
    for update
  loop
    v_exercises := workouts.completed_exercises(v_workout.id);
    update workouts.workouts w
       set completed_published_at = now(),
           completed_published_sets = workouts.completed_sets_content(v_exercises)
     where w.id = v_workout.id;
    perform events.publish(
      'workout.completed.v2',
      workouts.completed_payload(v_workout) || jsonb_build_object('exercises', v_exercises)
    );
    v_published := v_published + 1;
  end loop;

  return v_published;
end;
$$;

revoke all on function workouts.completed_exercises(uuid) from public, anon, authenticated;
revoke all on function workouts.completed_sets_content(jsonb) from public, anon, authenticated;
revoke all on function workouts.completed_payload(workouts.workouts) from public, anon, authenticated;
revoke all on function workouts.publish_missing_sets() from public, anon, authenticated;
