/** Android's silent notification that counts down the rest, also on the lock screen (#295). */
import { eq } from 'drizzle-orm';
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';

import type { AppDb } from '@/db';
import { exercises, sets, workoutExercises } from '@/db/schema';
import { log } from '@/lib/log';

import type { RestCountdown } from './restTimer';

/** The app's own native module, in apps/mobile/modules/rest-countdown. */
export interface NativeRestCountdown {
  show: (endsAtMs: number, title: string, channelName: string) => void;
  hide: () => void;
}

/** Expo Go, older APKs and iPhone do not have the native module: the rest runs as before, without the notification. */
export function createRestCountdown(
  native: NativeRestCountdown | null,
  text: (sourceId: string | null) => { title: string; channelName: string },
  isEnabled: () => boolean,
): RestCountdown {
  const guarded = (operation: 'show' | 'hide', run: () => void) => {
    try {
      run();
    } catch (error) {
      log.warn('rest countdown: the notification failed', { error, flow: 'restTimer', operation });
    }
  };
  const hide = () => {
    if (native) guarded('hide', () => native.hide());
  };
  return {
    show: (endsAt, sourceId) => {
      if (!native) return;
      // Turned off during a rest: the one already shown would keep the old time.
      if (!isEnabled()) return hide();
      guarded('show', () => {
        const { title, channelName } = text(sourceId);
        native.show(endsAt.getTime(), title, channelName);
      });
    },
    hide,
  };
}

export const nativeRestCountdown = (): NativeRestCountdown | null =>
  Platform.OS === 'android' ? requireOptionalNativeModule<NativeRestCountdown>('RestCountdown') : null;

/** The exercise a set belongs to, for the title of the countdown; null when the set is gone. */
export function exerciseNameOfSet(db: AppDb, setId: string): string | null {
  const row = db
    .select({ name: exercises.name })
    .from(sets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(eq(sets.id, setId))
    .get();
  return row?.name ?? null;
}
