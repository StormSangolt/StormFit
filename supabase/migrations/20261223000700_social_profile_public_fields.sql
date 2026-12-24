-- social-service: other users get only the profile fields that identify someone (#6).
--
-- The policy "profiles: read all" makes every profile findable, and the table-wide grant
-- also handed out locale and timestamps. RLS picks rows, not columns, so the columns are
-- limited by the grant. It applies to the user's own row too: a later feature that needs
-- the own locale back from the server must read it through a function.

revoke select on social.profiles from authenticated;
grant select (id, username, display_name, avatar_url, is_private) on social.profiles to authenticated;
