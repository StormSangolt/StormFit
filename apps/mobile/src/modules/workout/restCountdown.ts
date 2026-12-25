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
  /** With the exercise's picture and a large time (#356). Missing in APK build 6. */
  showExercise?: (endsAtMs: number, title: string, channelName: string, picture: string | null) => void;
  hide: () => void;
}

/** What the notification says: `title` where the time stands alone, `exercise` and `picture` where there is room for them. */
export interface RestCountdownText {
  title: string;
  channelName: string;
  /** Null when the rest has no set. */
  exercise: string | null;
  /** Address of a picture that lies in the app; null without one. */
  picture: string | null;
}

/** Expo Go, older APKs and iPhone do not have the native module: the rest runs as before, without the notification. */
export function createRestCountdown(
  native: NativeRestCountdown | null,
  text: (sourceId: string | null) => RestCountdownText,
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
        const { title, channelName, exercise, picture } = text(sourceId);
        if (native.showExercise) native.showExercise(endsAt.getTime(), exercise ?? title, channelName, picture);
        else native.show(endsAt.getTime(), title, channelName);
      });
    },
    hide,
  };
}

export const nativeRestCountdown = (): NativeRestCountdown | null =>
  Platform.OS === 'android' ? requireOptionalNativeModule<NativeRestCountdown>('RestCountdown') : null;

/** The exercise a set belongs to, for the countdown; null when the set is gone. */
export function exerciseOfSet(db: AppDb, setId: string): { name: string; hevyTemplateId: string | null } | null {
  const row = db
    .select({ name: exercises.name, hevyTemplateId: exercises.hevyTemplateId })
    .from(sets)
    .innerJoin(workoutExercises, eq(workoutExercises.id, sets.workoutExerciseId))
    .innerJoin(exercises, eq(exercises.id, workoutExercises.exerciseId))
    .where(eq(sets.id, setId))
    .get();
  return row ?? null;
}
