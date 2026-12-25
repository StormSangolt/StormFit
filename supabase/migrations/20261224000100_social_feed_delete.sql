-- social-service: removes a deleted workout from the feed (#10).
--
-- workout.deleted.v1 has been waiting in the queue since #9; the first runs after this migration
-- handle what is there.

-- What the consumer remembers about a deleted workout, so that a late or repeated, older
-- workout.completed.v1 does not bring it back. No foreign key to feed_items: the deletion may
-- arrive before the workout does.
create table social.deleted_workouts (
  workout_id uuid not null,
  user_id uuid not null references social.profiles (id) on delete cascade,
  deleted_at timestamptz not null,
  primary key (workout_id, user_id)
);
create index deleted_workouts_user_id_idx on social.deleted_workouts (user_id);

grant all on social.deleted_workouts to service_role;
alter table social.deleted_workouts enable row level security;
-- No policies: only the consumer and service_role use it.

-- Handles up to p_limit waiting workout events and returns how many feed rows were added,
-- changed or removed. The time of the event decides, not the order the events arrive in.
-- Grants and the cron job from 20261223000600 stay as they are.
create or replace function social.consume_workout_events(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_queue constant text := 'social_workout_events';
  c_max_reads constant integer := 60; -- about an hour, so a passing fault loses no workout
  v_msg record;
  v_name text;
  v_payload jsonb;
  v_occurred_at timestamptz;
  v_rows integer;
  v_changed integer := 0;
begin
  -- One run at a time: a run that adds a row must see the deletions another run has handled.
  perform pg_advisory_xact_lock(hashtextextended('social.consume_workout_events', 0));

  -- A message that is read stays hidden for 30 seconds, so two runs never handle the same one.
  for v_msg in
    select msg_id, read_ct, message
    from pgmq.read(c_queue, 30, p_limit)
  loop
    begin
      v_name := v_msg.message ->> 'name';
      if v_name is null or v_name not in ('workout.completed.v1', 'workout.deleted.v1') then
        raise exception 'unexpected event name';
      end if;
      v_payload := v_msg.message -> 'payload';
      v_occurred_at := (v_msg.message ->> 'occurredAt')::timestamptz;
      if v_payload ->> 'workoutId' is null or v_payload ->> 'userId' is null or v_occurred_at is null then
        raise exception 'incomplete event';
      end if;

      v_rows := 0;
      insert into social.processed_events (event_id)
      values ((v_msg.message ->> 'eventId')::uuid)
      on conflict (event_id) do nothing;
      if found and v_name = 'workout.deleted.v1' then
        -- Remembered per user, so an event with someone else's workout id changes nothing for them.
        insert into social.deleted_workouts as d (workout_id, user_id, deleted_at)
        select (v_payload ->> 'workoutId')::uuid, p.id, v_occurred_at
        from social.profiles p
        where p.id = (v_payload ->> 'userId')::uuid
        on conflict (workout_id, user_id) do update
          set deleted_at = greatest(d.deleted_at, excluded.deleted_at);

        -- A newer row stays: the workout was pushed again by another phone after this deletion.
        delete from social.feed_items f
        where f.workout_id = (v_payload ->> 'workoutId')::uuid
          and f.user_id = (v_payload ->> 'userId')::uuid
          and f.updated_at <= v_occurred_at;
        get diagnostics v_rows = row_count;
      elsif found then
        -- No profile means the account is deleted: the event is dropped.
        -- updated_at is the time of the event, so a late, older event never wins over a newer one.
        insert into social.feed_items as f
          (workout_id, user_id, started_at, ended_at, notes, visibility, summary, updated_at)
        select
          (v_payload ->> 'workoutId')::uuid,
          p.id,
          (v_payload ->> 'startedAt')::timestamptz,
          (v_payload ->> 'endedAt')::timestamptz,
          v_payload ->> 'notes',
          v_payload ->> 'visibility',
          v_payload -> 'summary',
          v_occurred_at
        from social.profiles p
        where p.id = (v_payload ->> 'userId')::uuid
          and not exists (
            select 1 from social.deleted_workouts d
            where d.workout_id = (v_payload ->> 'workoutId')::uuid
              and d.user_id = p.id
              and d.deleted_at >= v_occurred_at
          )
        on conflict (workout_id) do update
          set started_at = excluded.started_at,
              ended_at = excluded.ended_at,
              notes = excluded.notes,
              visibility = excluded.visibility,
              summary = excluded.summary,
              updated_at = excluded.updated_at
          -- Workout ids are made by clients: never let one user's event change another's row.
          where f.user_id = excluded.user_id and f.updated_at < excluded.updated_at;
        get diagnostics v_rows = row_count;
      end if;

      -- Deleted, not archived: the feed row has what is needed, and the event has the user's notes.
      perform pgmq.delete(c_queue, v_msg.msg_id);
      v_changed := v_changed + v_rows;
    exception when others then
      -- One bad message must not stop the others. It is tried again on a later run, and set
      -- aside in the queue's archive when it keeps failing. Only the error code is logged.
      raise warning 'social.consume_workout_events: message % failed (%), read % times',
        v_msg.msg_id, sqlstate, v_msg.read_ct;
      if v_msg.read_ct >= c_max_reads then
        perform pgmq.archive(c_queue, v_msg.msg_id);
      end if;
    end;
  end loop;

  return v_changed;
end;
$$;
