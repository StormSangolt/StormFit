/** «Slett konto» (#28): the account on the server first, then this phone's data, then the sign-in. */
import { eq } from 'drizzle-orm';
import { File, Paths } from 'expo-file-system';

import type { AppDb } from '@/db';
import { workouts } from '@/db/schema';
import { log } from '@/lib/log';
import type { Result } from '@/lib/result';
import { deleteAccount, signOut } from '@/modules/auth';
import { clearLocalUser } from '@/modules/sync';

/** Export files stay in the cache after sharing, so they are removed with the account. */
export const EXPORT_FILES = { csv: 'stormfit-workouts.csv', json: 'stormfit-data.json' } as const;

export type DeleteAccountOutcome =
  | { kind: 'deleted' }
  /** The server did not confirm: nothing on the phone is touched and the user stays signed in. */
  | { kind: 'failed'; code: string }
  /** The account is gone and the user signed out, but clearing this phone failed. */
  | { kind: 'localDataLeft'; code: string };

/** The profile picture (#2), from the social module. */
export interface AccountPicture {
  remove: () => Promise<Result<unknown>>;
  forget: () => void;
}

export async function deleteAccountAndLocalData(
  db: AppDb,
  userId: string,
  forgetWorkouts: (workoutIds: readonly string[]) => void = () => undefined,
  picture?: AccountPicture,
): Promise<DeleteAccountOutcome> {
  // Files on the server do not go with the account, and afterwards nobody may remove them: so the picture goes first.
  const pictureRemoved = await picture?.remove();
  if (pictureRemoved && !pictureRemoved.ok) return { kind: 'failed', code: pictureRemoved.code };
  const deleted = await deleteAccount();
  if (!deleted.ok) return { kind: 'failed', code: deleted.code };

  const workoutIds = db.select({ id: workouts.id }).from(workouts).where(eq(workouts.userId, userId)).all().map((w) => w.id);
  clearLocalUser(db, userId);
  forgetWorkouts(workoutIds);
  picture?.forget();
  removeExportFiles();
  await signOut();
  // Again once sync has stopped: a pull that was under way may have written rows back.
  const cleared: Result = clearLocalUser(db, userId);
  return cleared.ok ? { kind: 'deleted' } : { kind: 'localDataLeft', code: cleared.code };
}

function removeExportFiles(): void {
  for (const name of Object.values(EXPORT_FILES)) {
    try {
      const file = new File(Paths.cache, name);
      if (file.exists) file.delete();
    } catch (error) {
      log.warn('Could not remove an export file', { error, flow: 'profile', operation: 'deleteAccount' });
    }
  }
}
