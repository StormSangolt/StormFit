-- workout-service: workout.completed.v3 has what hevy-sync needs to put a workout in Hevy (#20, #21).
--
-- v3 is v2 with the title, the notes on exercises and what is needed to find or create each exercise
-- in Hevy. The user's notes on exercises are for the user's own Hevy account only, so v3 must never go
-- to social-service. hevy-sync also hears about deleted workouts, so one that waits is not sent.

-- Waits for publishes under way and holds back new ones until routing and function have changed.
do $$ begin lock table workouts.workouts in access exclusive mode; end $$;

insert into events.subscriptions (event_name, queue_name) values
  ('workout.completed.v3', 'hevy_workout_events'),
  ('workout.deleted.v1', 'hevy_workout_events');
delete from events.subscriptions where event_name = 'workout.completed.v1' and queue_name = 'hevy_workout_events';

comment on column workouts.workouts.completed_published_content is
  'Fingerprint of the workout as last published. Written only by workouts.publish_workout_completed.';

-- p_payload is what completed_payload returned, so v2 and v3 about one change say the same.
create function workouts.completed_payload_v3(p_workout workouts.workouts, p_payload jsonb)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select p_payload || jsonb_build_object(
    'title', p_workout.title,
    'exercises', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'exerciseId', we.exercise_id,
            'name', e.name,
            'type', e.type,
            'notes', we.notes,
            'hevyTemplateId', e.hevy_template_id,
            'primaryMuscles', to_jsonb(e.primary_muscles),
            'secondaryMuscles', to_jsonb(e.secondary_muscles),
            'equipment', e.equipment,
            'sets', done.sets
          )
          order by we.position, we.id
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
        where we.workout_id = p_workout.id and done.sets is not null
      ),
      '[]'::jsonb
    )
  );
$$;

revoke all on function workouts.completed_payload_v3(workouts.workouts, jsonb) from public, anon, authenticated;

-- Publishes one finished workout if it is new or has changed since the last event, as v2 to the feed
-- and v3 to hevy-sync. v1 has no readers left and is no longer sent.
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
  if v_workout.completed_published_at is not null
    and v_workout.completed_published_content is not distinct from v_content
    and v_workout.completed_published_sets is not distinct from v_sets then
    return false;
  end if;

  update workouts.workouts w
     set completed_published_at = now(),
         completed_published_content = v_content,
         completed_published_sets = v_sets
   where w.id = v_workout.id;

  v_payload := workouts.completed_payload(v_workout);
  perform events.publish('workout.completed.v2', v_payload || jsonb_build_object('exercises', v_exercises));
  perform events.publish('workout.completed.v3', workouts.completed_payload_v3(v_workout, v_payload));

  return true;
end;
$$;

-- Workouts finished in the last day were only published as v1, which cannot be sent to Hevy.
-- hevy-sync decides which of them it wants. The feed already has them and gets nothing.
select events.publish('workout.completed.v3', workouts.completed_payload_v3(w, workouts.completed_payload(w)))
from workouts.workouts w
where w.ended_at > now() - interval '1 day' and w.completed_published_at is not null;
