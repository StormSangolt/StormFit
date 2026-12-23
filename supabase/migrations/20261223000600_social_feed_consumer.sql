-- social-service: turns workout.completed.v1 into one row in social.feed_items (#9).
--
-- Reads only its own queue and its own schema. Who may see a row is decided by the RLS policy
-- on social.feed_items; a private workout gets a row too, but only its owner can read it.

-- Handles up to p_limit waiting workout.completed.v1 events and returns how many feed rows were
-- added or changed. workout.deleted.v1 comes on the same queue and is left waiting there (#10).
create function social.consume_workout_events(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_queue constant text := 'social_workout_events';
  c_max_reads constant integer := 60; -- about an hour, so a passing fault loses no workout
  v_msg record;
  v_payload jsonb;
  v_rows integer;
  v_changed integer := 0;
begin
  -- A message that is read stays hidden for 30 seconds, so two runs never handle the same one.
  for v_msg in
    select msg_id, read_ct, message
    from pgmq.read(c_queue, 30, p_limit, '{"name": "workout.completed.v1"}'::jsonb)
  loop
    begin
      v_payload := v_msg.message -> 'payload';
      if v_payload ->> 'workoutId' is null or v_payload ->> 'userId' is null then
        raise exception 'incomplete payload';
      end if;

      v_rows := 0;
      insert into social.processed_events (event_id)
      values ((v_msg.message ->> 'eventId')::uuid)
      on conflict (event_id) do nothing;
      if found then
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
          (v_msg.message ->> 'occurredAt')::timestamptz
        from social.profiles p
        where p.id = (v_payload ->> 'userId')::uuid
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

revoke all on function social.consume_workout_events(integer) from public, anon, authenticated;
grant execute on function social.consume_workout_events(integer) to service_role;

-- Runs every minute. pg_cron keeps a row per run for ever, so old rows from this service are removed daily.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('social-consume-workout-events', '* * * * *', 'select social.consume_workout_events()');
select cron.schedule(
  'social-clean-cron-history',
  '27 3 * * *',
  $$delete from cron.job_run_details d using cron.job j
    where j.jobid = d.jobid and j.jobname like 'social-%' and d.end_time < now() - interval '7 days'$$
);
