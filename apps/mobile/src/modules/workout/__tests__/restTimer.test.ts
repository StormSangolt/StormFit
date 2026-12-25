import { exercises } from '@/db/schema';
import { attempt, fail, ok, type Result } from '@/lib/result';
import {
  applyRestChoice,
  createNotificationAlarm,
  createRestTimer,
  describeRestSelection,
  endWorkoutAndStopRest,
  getRestSettings,
  restSecondsFor,
  setExerciseRest,
  stepRest,
  WORKOUT_ERRORS,
  type NotificationApi,
  type RestAlarm,
  type RestStore,
  type SavedRest,
} from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const T0 = new Date('2026-12-10T17:00:00.000Z');
const at = (s: number) => new Date(T0.getTime() + s * 1000);

function fakeAlarm() {
  const scheduled: Date[] = [];
  const cancelled: string[] = [];
  const alarm: RestAlarm = {
    schedule: (when) => {
      scheduled.push(when);
      return Promise.resolve(`alarm-${scheduled.length}`);
    },
    cancel: (id) => {
      cancelled.push(id);
      return Promise.resolve();
    },
  };
  return { alarm, scheduled, cancelled };
}

const flush = () => new Promise<void>((resolve) => setImmediate(() => resolve()));

describe('1.15 rest timer', () => {
  it('Given squat has a 180 s rest, when I tick a set, then the timer counts down from 180 s and the alarm goes off at 0', () => {
    let now = T0;
    const { alarm, scheduled } = fakeAlarm();
    const timer = createRestTimer({ now: () => now, alarm });

    timer.start(restSecondsFor(180)!);

    expect(timer.remainingS()).toBe(180);
    now = at(60);
    expect(timer.remainingS()).toBe(120);
    now = at(180);
    expect(timer.remainingS()).toBe(0);
    // The alarm is a scheduled notification, so it also fires with the app in the background.
    expect(scheduled).toEqual([at(180)]);
  });

  it("uses the user's choice for the exercise, and no timer when none is chosen", () => {
    expect(restSecondsFor(120)).toBe(120);
    expect(restSecondsFor(undefined)).toBeNull();
    expect(restSecondsFor(null)).toBeNull();
  });

  it('moves the alarm when time is added or removed, and cancels it when skipped', async () => {
    let now = T0;
    const { alarm, scheduled, cancelled } = fakeAlarm();
    const timer = createRestTimer({ now: () => now, alarm });
    timer.start(90);

    now = at(30);
    timer.adjust(15);
    expect(timer.remainingS()).toBe(75);
    expect(scheduled.at(-1)).toEqual(at(105));

    timer.adjust(-15);
    expect(scheduled.at(-1)).toEqual(at(90));

    timer.skip();
    await flush();
    expect(timer.get()).toBeNull();
    expect(cancelled).toEqual(['alarm-1', 'alarm-2', 'alarm-3']);
  });

  it('ticking the next set restarts the rest and replaces the alarm', async () => {
    let now = T0;
    const { alarm, scheduled, cancelled } = fakeAlarm();
    const timer = createRestTimer({ now: () => now, alarm });
    timer.start(120);
    now = at(10);
    timer.start(120);
    await flush();

    expect(timer.remainingS()).toBe(120);
    expect(scheduled).toEqual([at(120), at(130)]);
    expect(cancelled).toEqual(['alarm-1']);
  });
});

describe('rest time per exercise', () => {
  const USER = '00000000-0000-4000-8000-000000000001';
  const SQUAT = 'f0000000-0000-4000-8000-000000000001';
  const BENCH = 'f0000000-0000-4000-8000-000000000002';

  it('Given no choice, the timer is off; when I set 2:00 on squat, then only squat starts a 120 s rest, and turning it off removes it', async () => {
    const db = await createTestDb();
    const deps = { db, now: () => T0, newId: () => 'unused' };
    db.insert(exercises)
      .values([
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
      ])
      .run();
    expect(getRestSettings(db, USER)).toEqual({});

    setExerciseRest(deps, USER, SQUAT, 120);
    const settings = getRestSettings(db, USER);
    expect(restSecondsFor(settings[SQUAT])).toBe(120);
    expect(restSecondsFor(settings[BENCH])).toBeNull();

    setExerciseRest(deps, USER, SQUAT, 90);
    expect(getRestSettings(db, USER)).toEqual({ [SQUAT]: 90 });
    setExerciseRest(deps, USER, SQUAT, null);
    expect(getRestSettings(db, USER)).toEqual({});
  });
});

describe('the rest timer and failed saves (review findings)', () => {
  it('Given a running rest, when finishing the workout fails, then the countdown keeps going; when it succeeds, the rest stops', () => {
    const now = T0;
    const timer = createRestTimer({ now: () => now, alarm: fakeAlarm().alarm });
    timer.start(90);

    const failed = attempt(
      () =>
        endWorkoutAndStopRest(() => {
          throw new Error('disk full');
        }, timer),
      WORKOUT_ERRORS.saveFailed,
    );
    expect(failed).toEqual({ ok: false, code: WORKOUT_ERRORS.saveFailed.code });
    expect(endWorkoutAndStopRest(() => fail(WORKOUT_ERRORS.notActive), timer).ok).toBe(false);
    expect(timer.remainingS()).toBe(90);

    expect(endWorkoutAndStopRest(() => ok(), timer).ok).toBe(true);
    expect(timer.remainingS()).toBe(0);
  });

  it('Given the rest picker, when saving the choice fails, then it stays open; when it works, it closes', () => {
    let closed = false;
    const close = () => {
      closed = true;
    };
    const failing = (): Result => fail(WORKOUT_ERRORS.saveFailed);
    expect(applyRestChoice(failing, close).ok).toBe(false);
    expect(closed).toBe(false);
    expect(applyRestChoice(() => ok(), close).ok).toBe(true);
    expect(closed).toBe(true);
  });
});

describe('custom rest time', () => {
  it('Given the rest picker, when I tap + or −, then the time moves 15 s at a time and stays between 0:15 and 60:00', () => {
    expect(stepRest(90, 15)).toBe(105);
    expect(stepRest(105, -15)).toBe(90);
    expect(stepRest(15, -15)).toBe(15);
    expect(stepRest(3600, 15)).toBe(3600);
    // At the limits a tap changes nothing, so the picker shows that button dimmed and disabled.
    expect(stepRest(3590, 15)).toBe(3600);
  });
});

describe('the alarm can fail', () => {
  it('Given the phone refuses the notification, when a rest starts, then the countdown still runs and nothing throws', async () => {
    const now = T0;
    const timer = createRestTimer({
      now: () => now,
      alarm: { schedule: () => Promise.reject(new Error('channel refused')), cancel: () => Promise.resolve() },
    });
    timer.start(60);
    await Promise.resolve();
    await Promise.resolve();
    expect(timer.remainingS()).toBe(60);
    expect(() => timer.skip()).not.toThrow();
  });

  it('Given scheduling throws synchronously, when a rest starts, then the countdown still runs', () => {
    const now = T0;
    const timer = createRestTimer({
      now: () => now,
      alarm: {
        schedule: () => {
          throw new Error('native module missing');
        },
        cancel: () => Promise.resolve(),
      },
    });
    expect(() => timer.start(60)).not.toThrow();
    expect(timer.remainingS()).toBe(60);
  });
});

describe('the rest belongs to the set that started it', () => {
  it('Given I ticked set B and the rest runs, when I untick B by mistake, then the rest stops; unticking an older set A leaves it running', () => {
    const now = T0;
    const timer = createRestTimer({ now: () => now, alarm: fakeAlarm().alarm });
    timer.start(90, 'set-b');
    timer.stopIfFrom('set-a');
    expect(timer.remainingS()).toBe(90);
    timer.adjust(15);
    timer.stopIfFrom('set-b');
    expect(timer.get()).toBeNull();
  });
});

function fakePhone(overrides: Partial<NotificationApi> = {}) {
  const scheduled: { channelId: string | undefined }[] = [];
  const phone = { granted: false, canAskAgain: true, answer: false };
  const api: NotificationApi = {
    isAndroid: true,
    setHandler: () => undefined,
    createChannel: () => Promise.resolve(),
    getPermissions: () => Promise.resolve({ granted: phone.granted, canAskAgain: phone.canAskAgain }),
    requestPermissions: () => {
      phone.canAskAgain = false;
      phone.granted = phone.answer;
      return Promise.resolve({ granted: phone.granted });
    },
    scheduleAt: (_at, _content, channelId) => {
      scheduled.push({ channelId });
      return Promise.resolve(`n${scheduled.length}`);
    },
    cancel: () => Promise.resolve(),
    dismissShown: () => Promise.resolve(),
    ...overrides,
  };
  return { api, phone, scheduled };
}
const text = () => ({ title: 'Rest over', body: 'Next set' });

describe('rest alarm and notification permission (review findings)', () => {
  it('Given I said no to notifications, when I turn them on in settings and start a new rest, then the alarm is scheduled', async () => {
    const { api, phone, scheduled } = fakePhone();
    const alarm = createNotificationAlarm(api, text, () => at(-90));
    expect(await alarm.schedule(T0)).toBeNull();
    phone.granted = true; // turned on in the phone settings
    expect(await alarm.schedule(T0)).toBe('n1');
    expect(scheduled).toHaveLength(1);
  });

  it('Given setting up notifications failed once, when the next rest starts, then it tries again', async () => {
    let calls = 0;
    const { api, phone } = fakePhone({
      setHandler: () => {
        calls += 1;
        if (calls === 1) throw new Error('not ready');
      },
    });
    phone.granted = true;
    const alarm = createNotificationAlarm(api, text, () => at(-90));
    expect(await alarm.schedule(T0)).toBeNull();
    expect(await alarm.schedule(T0)).toBe('n1');
  });

  it('Given Android refuses the rest-timer channel, when the alarm is scheduled, then it uses the default channel', async () => {
    const { api, phone, scheduled } = fakePhone({ createChannel: () => Promise.reject(new Error('NullPointerException')) });
    phone.granted = true;
    const alarm = createNotificationAlarm(api, text, () => at(-90));
    expect(await alarm.schedule(T0)).toBe('n1');
    expect(scheduled[0]).toEqual({ channelId: undefined });
  });

  it('Given the channel was created, when the alarm is scheduled, then it uses the rest-timer channel', async () => {
    const { api, phone, scheduled } = fakePhone();
    phone.granted = true;
    await createNotificationAlarm(api, text, () => at(-90)).schedule(T0);
    expect(scheduled[0]).toEqual({ channelId: 'rest-timer' });
  });

  it('Given an iPhone, when the alarm is scheduled, then no Android channel is made or used (#301)', async () => {
    const createChannel = jest.fn(() => Promise.resolve());
    const { api, phone, scheduled } = fakePhone({ isAndroid: false, createChannel });
    phone.granted = true;
    expect(await createNotificationAlarm(api, text, () => at(-90)).schedule(T0)).toBe('n1');
    expect(createChannel).not.toHaveBeenCalled();
    expect(scheduled[0]).toEqual({ channelId: undefined });
  });

  it('Given an old «rest is over» in the list, when the next rest starts, then it is removed before the new alarm, also when that fails (#364)', async () => {
    const calls: string[] = [];
    const { api, phone } = fakePhone({
      dismissShown: () => {
        calls.push('dismissed');
        return calls.length > 1 ? Promise.reject(new Error('no')) : Promise.resolve();
      },
      scheduleAt: () => {
        calls.push('scheduled');
        return Promise.resolve('n1');
      },
    });
    phone.granted = true;
    const alarm = createNotificationAlarm(api, text, () => at(-90));
    expect(await alarm.schedule(T0)).toBe('n1');
    expect(await alarm.schedule(T0)).toBe('n1');
    expect(calls).toEqual(['dismissed', 'scheduled', 'dismissed', 'scheduled']);
  });

  it('Given the phone asks about notifications, when the rest is over before I answer, then no alarm is scheduled in the past (#301)', async () => {
    let now = at(-90);
    const { api, scheduled } = fakePhone({
      requestPermissions: () => {
        now = at(5);
        return Promise.resolve({ granted: true });
      },
    });
    expect(await createNotificationAlarm(api, text, () => now).schedule(T0)).toBeNull();
    expect(scheduled).toHaveLength(0);
  });
});

describe('rest picker marks exactly one choice', () => {
  it('Given the timer is off, when the picker opens, then only «Av» is marked', () => {
    expect(describeRestSelection(null)).toEqual({ marked: 'off' });
  });

  it('Given I tap 2:00 and then +15 s, then the mark leaves 2:00', () => {
    expect(describeRestSelection(120)).toEqual({ marked: 120 });
    expect(describeRestSelection(stepRest(120, 15))).toEqual({ marked: null });
    expect(describeRestSelection(stepRest(135, -15))).toEqual({ marked: 120 });
  });
});

describe('#294 «Hopp over» answers at once', () => {
  function setup() {
    const events: string[] = [];
    let saved: SavedRest | null = null;
    const deferred: (() => void)[] = [];
    const store: RestStore = {
      load: () => saved,
      save: (rest) => {
        saved = rest;
        events.push(rest ? 'saved' : 'cleared');
      },
    };
    const timer = createRestTimer({ now: () => T0, alarm: fakeAlarm().alarm, store, defer: (save) => deferred.push(save) });
    timer.setUser('user');
    timer.start(90);
    events.length = 0;
    timer.subscribe(() => events.push(timer.get() ? 'shown' : 'hidden'));
    return { timer, events, savedRest: () => saved, runDeferred: () => deferred.splice(0).forEach((save) => save()) };
  }

  it('Given a running rest, when I skip it, then it is hidden before anything is saved', () => {
    const { timer, events, runDeferred } = setup();
    timer.skip();
    expect(events).toEqual(['hidden']);
    runDeferred();
    expect(events).toEqual(['hidden', 'cleared']);
  });

  it('Given a rest that was just skipped, when the kept rest is read, then it does not come back', () => {
    const { timer, savedRest } = setup();
    timer.skip();
    expect(savedRest()).not.toBeNull();
    timer.setUser(null);
    timer.setUser('user');
    expect(timer.get()).toBeNull();
    expect(savedRest()).toBeNull();
  });

  it('Given a new rest starts right after a skip, when the late save runs, then the new rest is kept', () => {
    const { timer, savedRest, runDeferred } = setup();
    timer.skip();
    timer.start(120);
    runDeferred();
    expect(savedRest()?.totalS).toBe(120);
  });
});
