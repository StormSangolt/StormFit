-- Local development seed. Migrations seed the starter exercises; a local Hevy list is loaded with
-- `npm run db:exercise-library` (see docs/OPERATIONS.md).

-- Local test user for dev auto sign-in (task 1.2). Local only: seed.sql never
-- runs against production. The password is a throwaway for the local stack.
-- Matches EXPO_PUBLIC_DEV_USER_EMAIL / EXPO_PUBLIC_DEV_USER_PASSWORD in apps/mobile/.env.example.
do $$
declare
  uid uuid := '00000000-0000-4000-8000-000000000001';
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change, email_change_token_new
  ) values (
    '00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
    'dev@stormfit.test', extensions.crypt('stormfit-dev', extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}', '{}', now(), now(),
    '', '', '', ''
  ) on conflict (id) do nothing;

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    uid, uid, uid::text,
    jsonb_build_object('sub', uid::text, 'email', 'dev@stormfit.test', 'email_verified', true),
    'email', now(), now(), now()
  ) on conflict do nothing;
end $$;
