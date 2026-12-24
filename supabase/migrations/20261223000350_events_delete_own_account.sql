-- Platform: a signed-in user can delete their own account (#28).
--
-- Deleting the row in auth.users ends the sign-in and cascades to everything the user owns in
-- workouts, social and hevy. Queued events are not rows with a foreign key, so they are removed
-- here, through events only: no service reads or writes another service's tables.

-- Removes every message about a user from all queues and their archives: those where any field
-- directly in the payload is the user's id (userId, but also followerId and followeeId).
create function events.forget_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_queue text;
begin
  for v_queue in select lower(queue_name) from pgmq.meta loop
    execute format('delete from pgmq.%I where jsonb_path_exists(message -> ''payload'', ''$.* ? (@ == $id)'', $1)', 'q_' || v_queue)
      using jsonb_build_object('id', p_user_id);
    execute format('delete from pgmq.%I where jsonb_path_exists(message -> ''payload'', ''$.* ? (@ == $id)'', $1)', 'a_' || v_queue)
      using jsonb_build_object('id', p_user_id);
  end loop;
end;
$$;

revoke all on function events.forget_user(uuid) from public, anon, authenticated;
grant execute on function events.forget_user(uuid) to service_role;

-- Takes no argument on purpose: the only account it can delete is the caller's own.
-- Calling it again after the account is gone does nothing, so a retry after a lost answer is safe.
create function public.delete_own_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;

  select lower(email) into v_email from auth.users where id = v_uid;
  delete from auth.users where id = v_uid;
  -- Supabase Auth's own log has the email address and no foreign key to the user. Rows are matched
  -- on the user id, and on the address for those written without one.
  delete from auth.audit_log_entries
  where payload ->> 'actor_id' = v_uid::text
     or payload -> 'traits' ->> 'user_id' = v_uid::text
     or lower(payload ->> 'actor_username') = v_email
     or lower(payload -> 'traits' ->> 'user_email') = v_email;
  -- Last: the cascade publishes workout.deleted.v1 for each finished workout, and waits for a
  -- publish of the user's workouts that is under way.
  perform events.forget_user(v_uid);
end;
$$;

revoke all on function public.delete_own_account() from public, anon;
grant execute on function public.delete_own_account() to authenticated;
