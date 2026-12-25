-- social-service: profile pictures (#2).
--
-- One file per picture, `<user id>/<random id>.jpg`, in the bucket `avatars`. The bucket is public, so the
-- app can show pictures without a signed link: whoever has the address can open the picture, and the random
-- part keeps addresses from being guessed. A new picture gets a new name, so no phone shows an old one.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/jpeg']);

-- Only the user's own folder, and only while the account exists: a sign-in on another phone stays valid for a while
-- after the account is deleted, and nobody could remove a file added then. No update policy: a file is never overwritten, not even by its owner.
-- Reading here is for listing and removing; showing a picture goes through the public address.
create policy "avatars: read own"
  on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars: add own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and exists (select 1 from social.profiles p where p.id = (select auth.uid()))
    and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$')
  );
create policy "avatars: remove own"
  on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- `avatar_url` holds the path in the bucket, not an address. Users write it themselves, and a free address
-- would make other people's phones fetch from any server. Nothing has written it before.
update social.profiles set avatar_url = null where avatar_url is not null;
alter table social.profiles add constraint profiles_avatar_url_own_path
  check (avatar_url ~ ('^' || id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$'));
