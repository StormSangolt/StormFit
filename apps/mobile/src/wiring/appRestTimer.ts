import { db } from '@/db';
import i18n from '@/i18n';
import { defaultPreferencesStore } from '@/lib/preferences';
import { exerciseImageUri } from '@/modules/exercises';
import {
  createRestCountdown,
  createRestTimer,
  exerciseOfSet,
  nativeRestCountdown,
  notificationAlarm,
  type RestAlarm,
  restStore,
} from '@/modules/workout';

/** Wraps a rest alarm so scheduling is skipped when the user disables rest alerts in Settings. */
export function createGatedRestAlarm(baseAlarm: RestAlarm, isEnabled: () => boolean): RestAlarm {
  return {
    schedule: async (at) => {
      if (!isEnabled()) return null;
      return baseAlarm.schedule(at);
    },
    cancel: (id) => baseAlarm.cancel(id),
  };
}

const baseAlarm = notificationAlarm(() => ({
  title: i18n.t('workout:rest.doneTitle'),
  body: i18n.t('workout:rest.doneBody'),
}));

const isEnabled = () => defaultPreferencesStore.get().restSoundEnabled;

/** The app's one rest timer. Lives outside the screens, so it keeps running when the workout view is closed. */
export const appRestTimer = createRestTimer({
  now: () => new Date(),
  alarm: createGatedRestAlarm(baseAlarm, isEnabled),
  countdown: createRestCountdown(
    nativeRestCountdown(),
    (sourceId) => {
      const exercise = sourceId ? exerciseOfSet(db, sourceId) : null;
      return {
        title: exercise ? i18n.t('workout:rest.countdownFor', { exercise: exercise.name }) : i18n.t('workout:rest.countdownTitle'),
        channelName: i18n.t('workout:rest.countdownChannel'),
        exercise: exercise?.name ?? null,
        picture: exerciseImageUri(exercise?.hevyTemplateId),
      };
    },
    isEnabled,
  ),
  // Read only after the local database is migrated (appRestTimer.setUser() in the root layout, after sign-in is known).
  store: restStore(db),
  defer: (save) => void setTimeout(save, 50),
});
