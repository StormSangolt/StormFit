-- social-service: the username is chosen when the account is created (#255).
--
-- The app sends it as sign-up metadata. The profile is made in the same transaction as the
-- account, so the unique constraint decides: of two sign-ups with the same name at the same
-- time, one gets it and the other gets no account. The format check on social.profiles applies too.
-- Metadata can be changed by the user later, so it is read only here; social.profiles is the truth.
create or replace function social.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into social.profiles (id, username)
  values (new.id, nullif(lower(btrim(new.raw_user_meta_data ->> 'username')), ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function social.handle_new_user() from public, anon, authenticated;

-- Supabase Auth has no error code of its own for a refused profile. The app asks this
-- after a failed sign-up, to tell a taken name from another fault. Before sign-in there is no user, so anon may
-- call it. It answers yes or no for one exact name and never says whose it is.
create function public.is_username_taken(p_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from social.profiles where username = lower(btrim(p_username)));
$$;

revoke all on function public.is_username_taken(text) from public;
grant execute on function public.is_username_taken(text) to anon, authenticated;
