-- hevy-sync: save, replace and remove the user's Hevy API key (#18).
--
-- The key goes in through save_hevy_key and never comes out again: no function returns it, and
-- the app has no access to the hevy or vault schemas. The app can only ask whether a key exists.
-- The functions are in `public` because the hevy schema is not exposed to the API.
--
-- Nothing here puts the key in an error message, and a key with the wrong shape is a `false`
-- answer instead of an exception, so Postgres has no failed statement to log.

-- A link and its secret live and die together, also when the account is deleted (cascade).
create function hevy.delete_link_secret()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from vault.secrets where id = old.vault_secret_id;
  return null;
end;
$$;

revoke all on function hevy.delete_link_secret() from public, anon, authenticated;

create trigger links_delete_secret
  after delete on hevy.links
  for each row execute function hevy.delete_link_secret();

create trigger links_delete_replaced_secret
  after update of vault_secret_id on hevy.links
  for each row when (old.vault_secret_id is distinct from new.vault_secret_id)
  execute function hevy.delete_link_secret();

-- Saves or replaces the caller's key. False when it cannot be a key (length, spaces, odd
-- characters); a key saved before is then kept. Whether Hevy accepts the key is not checked here.
create function public.save_hevy_key(p_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_secret_id uuid;
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_key is null or p_key !~ '^[\u0021-\u007e]{20,200}$' then
    return false;
  end if;

  -- One save or remove at a time per user, so two phones cannot leave a secret without a link.
  perform pg_advisory_xact_lock(hashtextextended('hevy.links:' || v_uid::text, 0));

  -- Always a new secret. create_secret writes its argument in plain text before it encrypts it in
  -- a second write, which would leave the key on disk; update_secret only writes the encrypted one.
  v_secret_id := vault.create_secret('placeholder', null, 'Hevy API key');
  perform vault.update_secret(v_secret_id, p_key);

  insert into hevy.links as l (user_id, vault_secret_id)
  values (v_uid, v_secret_id)
  on conflict (user_id) do update
    set vault_secret_id = excluded.vault_secret_id, updated_at = now();
  return true;
end;
$$;

-- Removes the caller's key. Doing it again does nothing.
create function public.remove_hevy_key()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('hevy.links:' || v_uid::text, 0));
  delete from hevy.links where user_id = v_uid;
end;
$$;

-- Whether the caller has a key. The only thing the app can learn about it.
create function public.has_hevy_key()
returns boolean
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
  return exists (select 1 from hevy.links where user_id = v_uid);
end;
$$;

revoke all on function public.save_hevy_key(text) from public, anon, authenticated, service_role;
revoke all on function public.remove_hevy_key() from public, anon, authenticated, service_role;
revoke all on function public.has_hevy_key() from public, anon, authenticated, service_role;
grant execute on function public.save_hevy_key(text) to authenticated;
grant execute on function public.remove_hevy_key() to authenticated;
grant execute on function public.has_hevy_key() to authenticated;
