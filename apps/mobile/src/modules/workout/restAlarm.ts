/** Local notification that fires when the rest time is over, also when the app is in the background. */
import {
  AndroidImportance,
  cancelScheduledNotificationAsync,
  dismissNotificationAsync,
  getPermissionsAsync,
  getPresentedNotificationsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  SchedulableTriggerInputTypes,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';

import { log } from '@/lib/log';

import type { RestAlarm } from './restTimer';

const CHANNEL = 'rest-timer';
/** What expo-notifications calls notifications it did not make, such as the countdown in rest-countdown. */
const FOREIGN = 'expo-notifications://foreign_notifications';

/** The parts of expo-notifications the alarm uses; passed in so tests can fake the phone. */
export interface NotificationApi {
  isAndroid: boolean;
  setHandler: () => void;
  createChannel: (id: string) => Promise<unknown>;
  getPermissions: () => Promise<{ granted: boolean; canAskAgain: boolean }>;
  requestPermissions: () => Promise<{ granted: boolean }>;
  scheduleAt: (at: Date, content: { title: string; body: string }, channelId: string | undefined) => Promise<string>;
  cancel: (id: string) => Promise<void>;
  /** Removes the alarms of earlier rests that are still in the notification list. */
  dismissShown: () => Promise<void>;
}

/**
 * A local notification at the end of the rest; works with the app in the background.
 * Every failure is caught: the countdown on screen is what matters, the alarm is a bonus.
 */
export function createNotificationAlarm(
  api: NotificationApi,
  text: () => { title: string; body: string },
  now: () => Date = () => new Date(),
): RestAlarm {
  // Set up once, but a failed setup is tried again at the next rest.
  let setup: Promise<{ channelId: string | undefined }> | null = null;
  const ensureSetup = () => {
    setup ??= (async () => {
      api.setHandler();
      if (!api.isAndroid) return { channelId: undefined };
      try {
        await api.createChannel(CHANNEL);
        return { channelId: CHANNEL };
      } catch (error) {
        // Some phones (and Expo Go) refuse the channel: use the default channel instead.
        log.warn('rest alarm: could not create the notification channel, using the default', {
          error,
          flow: 'restTimer',
          operation: 'createChannel',
        });
        return { channelId: undefined };
      }
    })().catch((error: unknown) => {
      setup = null;
      throw error;
    });
    return setup;
  };

  // The permission is read again for every rest, so turning notifications on in settings works at once.
  const permitted = async () => {
    const current = await api.getPermissions();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await api.requestPermissions()).granted;
  };

  // An old «rest is over» says nothing once the next rest runs. Android 16 also groups it with the countdown and
  // then mutes the next alarm (#364).
  const dismissShown = async () => {
    try {
      await api.dismissShown();
    } catch (error) {
      log.warn('rest alarm: could not remove the old notification', { error, flow: 'restTimer', operation: 'dismissShown' });
    }
  };

  return {
    schedule: async (at) => {
      try {
        const { channelId } = await ensureSetup();
        if (!(await permitted())) return null;
        // The rest can end while the phone asks for permission; iOS refuses a time in the past.
        if (at.getTime() <= now().getTime()) return null;
        await dismissShown();
        return await api.scheduleAt(at, text(), channelId);
      } catch (error) {
        log.warn('rest alarm: could not schedule the notification', { error, flow: 'restTimer', operation: 'schedule' });
        return null;
      }
    },
    cancel: async (id) => {
      try {
        await api.cancel(id);
      } catch (error) {
        log.warn('rest alarm: could not cancel the notification', { error, flow: 'restTimer', operation: 'cancel' });
      }
    },
  };
}

/** The real phone: expo-notifications. */
export const expoNotificationApi: NotificationApi = {
  isAndroid: Platform.OS === 'android',
  setHandler: () =>
    setNotificationHandler({
      // Show the alarm also while the app is open.
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    }),
  createChannel: (id) =>
    setNotificationChannelAsync(id, {
      name: 'Rest timer',
      importance: AndroidImportance.HIGH,
    }),
  getPermissions: () => getPermissionsAsync(),
  requestPermissions: () => requestPermissionsAsync(),
  scheduleAt: (at, content, channelId) =>
    scheduleNotificationAsync({
      content: { ...content, sound: true },
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: at,
        ...(channelId ? { channelId } : {}),
      },
    }),
  cancel: (id) => cancelScheduledNotificationAsync(id),
  dismissShown: async () => {
    const shown = await getPresentedNotificationsAsync();
    const own = shown.map((n) => n.request.identifier).filter((id) => !id.startsWith(FOREIGN));
    await Promise.all(own.map((id) => dismissNotificationAsync(id)));
  },
};

export const notificationAlarm = (text: () => { title: string; body: string }): RestAlarm =>
  createNotificationAlarm(expoNotificationApi, text);
