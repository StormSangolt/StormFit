-- hevy-sync: turns workout.completed.v1 into one row in hevy.sync_jobs (#19).
--
-- Reads only its own queue and its own schema. Nothing is sent to Hevy here; a later worker
-- picks up the queued jobs.

-- The event is the only place this service can get the workout's data from: it may not read the
-- workouts schema, and a finished workout is published only once. It has the user's notes, so the
-- worker must set it to null when the job has succeeded.
alter table hevy.sync_jobs add column payload jsonb;
comment on column hevy.sync_jobs.payload is
  'Payload of the workout.completed event. Set to null when the job has succeeded.';

-- Handles up to p_limit waiting events and returns how many new jobs were made.
-- Whether sync is on is decided when the event is first handled: off then means no job, also if
-- the same event is delivered again after sync is turned on.
create function hevy.consume_workout_events(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_queue constant text := 'hevy_workout_events';
  c_max_reads constant integer := 60; -- about an hour, so a passing fault loses no job
  v_msg record;
  v_payload jsonb;
  v_new integer;
  v_created integer := 0;
begin
  -- A message that is read stays hidden for 30 seconds, so two runs never handle the same one.
  for v_msg in select msg_id, read_ct, message from pgmq.read(c_queue, 30, p_limit) loop
    begin
      if v_msg.message ->> 'name' is distinct from 'workout.completed.v1' then
        raise exception 'unexpected event name';
      end if;
      v_payload := v_msg.message -> 'payload';
      if v_payload ->> 'workoutId' is null or v_payload ->> 'userId' is null then
        raise exception 'incomplete payload';
      end if;

      v_new := 0;
      insert into hevy.processed_events (event_id)
      values ((v_msg.message ->> 'eventId')::uuid)
      on conflict (event_id) do nothing;
      if found then
        -- The primary key on workout_id also covers a new event about the same workout.
        insert into hevy.sync_jobs (workout_id, user_id, payload)
        select (v_payload ->> 'workoutId')::uuid, l.user_id, v_payload
        from hevy.links l
        where l.user_id = (v_payload ->> 'userId')::uuid and l.enabled
        on conflict (workout_id) do nothing;
        get diagnostics v_new = row_count;
      end if;

      -- Deleted, not archived: the job keeps the payload, and without a job nobody needs the notes.
      perform pgmq.delete(c_queue, v_msg.msg_id);
      v_created := v_created + v_new;
    exception when others then
      -- One bad message must not stop the others. It is tried again on a later run, and set
      -- aside in the queue's archive when it keeps failing. Only the error code is logged.
      raise warning 'hevy.consume_workout_events: message % failed (%), read % times',
        v_msg.msg_id, sqlstate, v_msg.read_ct;
      if v_msg.read_ct >= c_max_reads then
        perform pgmq.archive(c_queue, v_msg.msg_id);
      end if;
    end;
  end loop;

  return v_created;
end;
$$;

revoke all on function hevy.consume_workout_events(integer) from public, anon, authenticated;
grant execute on function hevy.consume_workout_events(integer) to service_role;

-- Runs every minute. pg_cron keeps a row per run for ever, so old rows from this job are removed daily.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule('hevy-consume-workout-events', '* * * * *', 'select hevy.consume_workout_events()');
select cron.schedule(
  'hevy-clean-cron-history',
  '17 3 * * *',
  $$delete from cron.job_run_details d using cron.job j
    where j.jobid = d.jobid and j.jobname like 'hevy-%' and d.end_time < now() - interval '7 days'$$
);
