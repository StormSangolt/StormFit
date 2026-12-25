/**
 * The user's own profile picture (#2). A new picture gets a new random name in the user's folder, then the profile
 * points to it, and last the old files are removed. If it stops halfway, the profile still shows a picture that exists.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { log } from '@/lib/log';
import { ok, type Result } from '@/lib/result';
import { supabase } from '@/lib/supabase';

import { SOCIAL_ERRORS } from './errors';
import { request, REQUEST_TIMEOUT_MS } from './request';

const BUCKET = 'avatars';
/** A picture is up to 1 MB, which takes longer than a normal request on a bad network. */
const UPLOAD_TIMEOUT_MS = 30_000;

/** The public address of a picture. Needs no request. */
export const avatarUri = (path: string): string => supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

interface StorageAnswer {
  data: unknown;
  error: { message: string; status?: number } | null;
}

/** A storage answer in the form `request` reads: status 0 when no answer came. */
const answer = (query: PromiseLike<StorageAnswer>) =>
  Promise.resolve(query).then(({ data, error }) => ({ data, error: error && {}, status: error ? (error.status ?? 0) : 200 }));

const setPath = (client: SupabaseClient, userId: string, path: string | null) =>
  request(
    client.schema('social').from('profiles').update({ avatar_url: path }).eq('id', userId),
    'setAvatar',
    SOCIAL_ERRORS.avatarFailed,
    REQUEST_TIMEOUT_MS,
  );

/** Removes the user's files, except `keep`. */
async function removeFiles(client: SupabaseClient, userId: string, keep: string | null): Promise<Result<unknown>> {
  const bucket = client.storage.from(BUCKET);
  const listed = await request(answer(bucket.list(userId, { limit: 1000 })), 'listAvatars', SOCIAL_ERRORS.avatarFailed, REQUEST_TIMEOUT_MS);
  if (!listed.ok) return listed;
  const old = ((listed.value ?? []) as { name: string }[]).map((file) => `${userId}/${file.name}`).filter((path) => path !== keep);
  if (old.length === 0) return ok(null);
  return request(answer(bucket.remove(old)), 'removeAvatars', SOCIAL_ERRORS.avatarFailed, REQUEST_TIMEOUT_MS);
}

/** Old files are not shown anywhere, so the change stands also when removing them fails; the next change tries again. */
async function tidy(client: SupabaseClient, userId: string, keep: string): Promise<void> {
  const removed = await removeFiles(client, userId, keep);
  if (!removed.ok) log.warn('Old profile pictures were not removed', { code: removed.code, flow: 'social', operation: 'tidyAvatars' });
}

/** Stores a JPEG as the user's picture and gives its path. */
export async function saveAvatar(
  client: SupabaseClient,
  userId: string,
  jpeg: ArrayBuffer,
  newId: () => string,
): Promise<Result<string>> {
  const path = `${userId}/${newId()}.jpg`;
  const uploaded = await request(
    // Servers in between may keep a copy this long, so a removed picture is gone within minutes. The app has its own cache.
    answer(client.storage.from(BUCKET).upload(path, jpeg, { contentType: 'image/jpeg', cacheControl: '300' })),
    'uploadAvatar',
    SOCIAL_ERRORS.avatarFailed,
    UPLOAD_TIMEOUT_MS,
  );
  if (!uploaded.ok) return uploaded;
  const shown = await setPath(client, userId, path);
  if (!shown.ok) return shown;
  await tidy(client, userId, path);
  return ok(path);
}

/** Removes the picture from the profile and the server. Fails when a file is left, since the user asked for it to go. */
export async function removeAvatar(client: SupabaseClient, userId: string): Promise<Result<null>> {
  const hidden = await setPath(client, userId, null);
  if (!hidden.ok) return hidden;
  const removed = await removeFiles(client, userId, null);
  return removed.ok ? ok(null) : removed;
}
