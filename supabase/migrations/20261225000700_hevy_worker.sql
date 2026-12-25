-- hevy-sync: what the worker needs to send jobs to Hevy (#20, #21) and what the app may see of it (#22).
--
-- The worker is the Edge Function services/hevy-sync/functions/hevy-send-workouts. It connects to the
-- database and uses the functions in `hevy` below. Hevy has no idempotency key, so the job remembers
-- when a request with an unknown result may have been sent (`uncertain_since`), and the worker then
-- looks in Hevy before it sends the workout again.
--
-- Nothing is sent until the address and secret of the worker are put in Vault (docs/OPERATIONS.md).

create extension if not exists pg_net with schema extensions;

-- Custom exercises belong to one user's Hevy account, so the mapping does too. The table was never used.
alter table hevy.exercise_mappings drop constraint exercise_mappings_pkey;
alter table hevy.exercise_mappings
  add column user_id uuid not null references auth.users (id) on delete cascade,
  add primary key (user_id, exercise_id);

alter table hevy.sync_jobs
  add column payload_at timestamptz,
  add column next_attempt_at timestamptz not null default now(),
  add column claim_id uuid,
  add column locked_until timestamptz,
  add column uncertain_since timestamptz;
comment on column hevy.sync_jobs.payload is
  'Payload of the newest workout.completed.v3 event. Null when the job has succeeded or is skipped.';
comment on column hevy.sync_jobs.payload_at is 'When the event behind the payload, or the deletion, happened.';
comment on column hevy.sync_jobs.claim_id is 'The run that has the job. Answers from any other run are ignored.';
comment on column hevy.sync_jobs.uncertain_since is
  'Set right before the workout is sent, cleared when Hevy has refused it. While set, Hevy may have it.';
comment on column hevy.sync_jobs.last_error is
  'key_rejected, workout_rejected, unavailable or unexpected. Never text from Hevy.';
create index sync_jobs_due_idx on hevy.sync_jobs (next_attempt_at) where status in ('queued', 'running');

-- Jobs made from workout.completed.v1 have no sets, so they cannot be sent. A v3 event wakes them.
update hevy.sync_jobs set status = 'skipped', payload = null, updated_at = now() where status = 'queued';

-- Handles up to p_limit waiting events and returns how many jobs were made or changed.
create or replace function hevy.consume_workout_events(p_limit integer default 100)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_queue constant text := 'hevy_workout_events';
  c_max_reads constant integer := 60; -- about an hour, so a passing fault loses no job
  v_msg record;
  v_name text;
  v_payload jsonb;
  v_at timestamptz;
  v_rows integer;
  v_changed integer := 0;
begin
  -- A message that is read stays hidden for 30 seconds, so two runs never handle the same one.
  for v_msg in select msg_id, read_ct, message from pgmq.read(c_queue, 30, p_limit) loop
    begin
      v_name := v_msg.message ->> 'name';
      if v_name is null or v_name not in ('workout.completed.v1', 'workout.completed.v3', 'workout.deleted.v1') then
        raise exception 'unexpected event name';
      end if;
      v_payload := v_msg.message -> 'payload';
      if v_payload ->> 'workoutId' is null or v_payload ->> 'userId' is null then
        raise exception 'incomplete payload';
      end if;
      v_at := (v_msg.message ->> 'occurredAt')::timestamptz;

      v_rows := 0;
      insert into hevy.processed_events (event_id)
      values ((v_msg.message ->> 'eventId')::uuid)
      on conflict (event_id) do nothing;
      if found and v_name = 'workout.completed.v3' then
        -- Left out:
        -- - workouts that came from Hevy: the import gives them ids made from the file (version 5);
        -- - workouts from before sync was turned on, with a day's margin, so editing an old one does
        --   not put it in Hevy.
        -- locked_until stays: a run that had the job may still be making exercises in Hevy.
        -- An event about a job that is sent, or may be, changes nothing: Hevy would get it twice.
        insert into hevy.sync_jobs as j (workout_id, user_id, payload, payload_at)
        select (v_payload ->> 'workoutId')::uuid, l.user_id, v_payload, v_at
        from hevy.links l
        where l.user_id = (v_payload ->> 'userId')::uuid
          and l.enabled
          and substr((v_payload ->> 'workoutId')::uuid::text, 15, 1) <> '5'
          and (v_payload ->> 'endedAt')::timestamptz > l.created_at - interval '1 day'
        on conflict (workout_id) do update
          set status = 'queued', payload = excluded.payload, payload_at = excluded.payload_at,
              attempts = 0, last_error = null, next_attempt_at = now(), claim_id = null,
              updated_at = now()
          where j.user_id = excluded.user_id
            and j.status <> 'succeeded'
            and j.uncertain_since is null
            and (j.payload_at is null or j.payload_at < excluded.payload_at);
        get diagnostics v_rows = row_count;
      elsif found and v_name = 'workout.deleted.v1' then
        -- A deleted workout is not sent. The row stays, so an older event that comes late is ignored.
        insert into hevy.sync_jobs as j (workout_id, user_id, status, payload_at)
        select (v_payload ->> 'workoutId')::uuid, l.user_id, 'skipped', v_at
        from hevy.links l
        where l.user_id = (v_payload ->> 'userId')::uuid
        on conflict (workout_id) do update
          set status = 'skipped', payload = null, payload_at = excluded.payload_at,
              claim_id = null, last_error = null, updated_at = now()
          where j.user_id = excluded.user_id
            and j.status <> 'succeeded'
            and (j.payload_at is null or j.payload_at <= excluded.payload_at);
        get diagnostics v_rows = row_count;
      end if;

      -- Deleted, not archived: the job keeps the payload, and without a job nobody needs the notes.
      perform pgmq.delete(c_queue, v_msg.msg_id);
      v_changed := v_changed + v_rows;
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

  return v_changed;
end;
$$;

-- Gives the caller one job that is due, with the user's Hevy key, or no row.
-- One job at a time per user, so two runs never create the same custom exercise; the lock counts also
-- when the job has been taken from the run that set it. A job whose run died is given out again when its
-- lock has expired, and has failed after 20 tries.
create function hevy.claim_job()
returns table (workout_id uuid, user_id uuid, claim_id uuid, payload jsonb, uncertain_since timestamptz, api_key text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_workout_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('hevy.claim_job', 0));

  update hevy.sync_jobs j
     set status = 'failed', last_error = 'unexpected', claim_id = null, locked_until = null, updated_at = now()
   where j.status = 'running' and j.locked_until <= now() and j.attempts >= 20;

  select j.workout_id into v_workout_id
  from hevy.sync_jobs j
  join hevy.links l on l.user_id = j.user_id and l.enabled
  join vault.secrets s on s.id = l.vault_secret_id
  where j.payload is not null
    and ((j.status = 'queued' and j.next_attempt_at <= now())
      or (j.status = 'running' and j.locked_until <= now()))
    and not exists (
      select 1 from hevy.sync_jobs other
      where other.user_id = j.user_id and other.locked_until > now()
    )
  order by j.next_attempt_at, j.workout_id
  limit 1
  for update of j;
  if not found then
    return;
  end if;

  return query
  with claimed as (
    update hevy.sync_jobs j
       set status = 'running', attempts = j.attempts + 1, claim_id = gen_random_uuid(),
           locked_until = now() + interval '5 minutes', updated_at = now(),
           -- The last run died without an answer: the app may tell.
           last_error = case when j.status = 'running' then 'unexpected' else j.last_error end
     where j.workout_id = v_workout_id
    returning j.*
  )
  select c.workout_id, c.user_id, c.claim_id, c.payload, c.uncertain_since, s.decrypted_secret
  from claimed c
  join hevy.links l on l.user_id = c.user_id
  join vault.decrypted_secrets s on s.id = l.vault_secret_id;
end;
$$;

-- Called right before the workout is sent. False when the job is no longer this run's: the workout
-- was deleted or changed, or the key was removed. It must then not be sent.
create function hevy.mark_sending(p_workout_id uuid, p_claim_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update hevy.sync_jobs j
     set uncertain_since = coalesce(j.uncertain_since, now()), locked_until = now() + interval '5 minutes', updated_at = now()
   where j.workout_id = p_workout_id and j.claim_id = p_claim_id and j.status = 'running'
     and exists (select 1 from hevy.links l where l.user_id = j.user_id and l.enabled);
  return found;
end;
$$;

-- Stores how a run ended: 'succeeded', 'skipped', 'retry' or 'failed'. p_not_sent is true when it is
-- certain that Hevy does not have the workout. False when the job is no longer this run's.
-- A key refused after the user has saved a new one is a retry.
-- A retry waits 1, 2, 4 … minutes, at most 6 hours, and gives up after 20 tries (about three days).
create function hevy.finish_job(
  p_workout_id uuid, p_claim_id uuid, p_outcome text, p_hevy_workout_id text, p_error text, p_not_sent boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_outcome not in ('succeeded', 'skipped', 'retry', 'failed') then
    raise exception 'unknown outcome';
  end if;
  if p_error = 'key_rejected' and exists (
    select 1 from hevy.sync_jobs j
    join hevy.links l on l.user_id = j.user_id
    where j.workout_id = p_workout_id and j.claim_id = p_claim_id
      and l.updated_at > j.locked_until - interval '5 minutes'
  ) then
    p_outcome := 'retry';
  end if;
  update hevy.sync_jobs j
     set status = case
           when p_outcome <> 'retry' then p_outcome
           when j.attempts >= 20 then 'failed'
           else 'queued'
         end,
         payload = case when p_outcome in ('succeeded', 'skipped') then null else j.payload end,
         hevy_workout_id = coalesce(p_hevy_workout_id, j.hevy_workout_id),
         last_error = case when p_outcome in ('succeeded', 'skipped') then null else p_error end,
         next_attempt_at = now() + least(interval '1 minute' * power(2, least(j.attempts, 20) - 1), interval '6 hours'),
         uncertain_since = case when p_not_sent or p_outcome in ('succeeded', 'skipped') then null else j.uncertain_since end,
         claim_id = null, locked_until = null, updated_at = now()
   where j.workout_id = p_workout_id and j.claim_id = p_claim_id and j.status = 'running';
  return found;
end;
$$;

-- A new key: what Hevy refused because of the old one is tried again.
create function hevy.requeue_after_new_key()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update hevy.sync_jobs
     set status = 'queued', attempts = 0, next_attempt_at = now(), last_error = null, updated_at = now()
   where user_id = new.user_id and status in ('queued', 'failed') and last_error = 'key_rejected' and payload is not null;
  return null;
end;
$$;

create trigger links_requeue_after_new_key
  after update of vault_secret_id on hevy.links
  for each row when (old.vault_secret_id is distinct from new.vault_secret_id)
  execute function hevy.requeue_after_new_key();

-- No key: nothing more is sent, and the notes in the waiting jobs are not kept. A job that Hevy may
-- have is remembered without them, so the workout is not sent again with a later key.
create function hevy.drop_unsent_jobs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from hevy.sync_jobs where user_id = old.user_id and status <> 'succeeded' and uncertain_since is null;
  update hevy.sync_jobs
     set status = 'skipped', payload = null, claim_id = null, locked_until = null, last_error = null, updated_at = now()
   where user_id = old.user_id and status <> 'succeeded';
  return null;
end;
$$;

create trigger links_drop_unsent_jobs
  after delete on hevy.links
  for each row execute function hevy.drop_unsent_jobs();

-- Starts the worker when a job is due. Does nothing until its address and secret are in Vault.
create function hevy.wake_worker()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (
    select 1 from hevy.sync_jobs j
    where j.payload is not null
      and ((j.status = 'queued' and j.next_attempt_at <= now()) or (j.status = 'running' and j.locked_until <= now()))
  ) then
    return false;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'hevy_worker_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'hevy_worker_secret';
  if v_url is null or v_secret is null then
    return false;
  end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-worker-secret', v_secret),
    timeout_milliseconds := 5000
  );
  return true;
end;
$$;

-- What the app shows (#22): how many workouts were sent, and those that Hevy did not get at the first try.
create function public.hevy_sync_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'sent', (select count(*) from hevy.sync_jobs where user_id = v_uid and status = 'succeeded'),
    'problems', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'workoutId', workout_id,
        'state', case status when 'failed' then 'failed' else 'waiting' end,
        'error', last_error
      ) order by created_at desc, workout_id), '[]'::jsonb)
      from hevy.sync_jobs
      where user_id = v_uid and status in ('queued', 'running', 'failed') and last_error is not null
    )
  );
end;
$$;

-- «Prøv igjen»: the caller's workouts that Hevy did not get are due now. Returns how many.
create function public.retry_hevy_sync()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_rows integer;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  update hevy.sync_jobs
     set status = 'queued', attempts = 0, next_attempt_at = now(), updated_at = now()
   where user_id = v_uid and status in ('queued', 'failed') and last_error is not null and payload is not null;
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

revoke all on function hevy.claim_job() from public, anon, authenticated;
revoke all on function hevy.mark_sending(uuid, uuid) from public, anon, authenticated;
revoke all on function hevy.finish_job(uuid, uuid, text, text, text, boolean) from public, anon, authenticated;
revoke all on function hevy.requeue_after_new_key() from public, anon, authenticated;
revoke all on function hevy.drop_unsent_jobs() from public, anon, authenticated;
revoke all on function hevy.wake_worker() from public, anon, authenticated;
revoke all on function public.hevy_sync_status() from public, anon, authenticated, service_role;
revoke all on function public.retry_hevy_sync() from public, anon, authenticated, service_role;
grant execute on function public.hevy_sync_status() to authenticated;
grant execute on function public.retry_hevy_sync() to authenticated;

select cron.schedule('hevy-wake-worker', '* * * * *', 'select hevy.wake_worker()');
