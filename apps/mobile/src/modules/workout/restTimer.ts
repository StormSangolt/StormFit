import type { Result } from '@/lib/result';
import { log } from '@/lib/log';

/**
 * Rest timer: starts when a set is ticked and counts down to 0, where an alarm
 * (a local notification) goes off, also with the app in the background.
 * Pure logic; the clock and the alarm are passed in.
 */

/**
 * Rest time after ticking a set: the user's choice for the exercise, the same
 * in every routine. null means no timer (the default until the user turns it on).
 */
export function restSecondsFor(chosenS: number | null | undefined): number | null {
  return chosenS ?? null;
}

export interface RestAlarm {
  /** Schedules the alarm at `at`. Resolves to an id for `cancel`, or null if it could not be scheduled. */
  schedule: (at: Date) => Promise<string | null>;
  cancel: (id: string) => Promise<void>;
}

/** Shows the time left outside the app while a rest runs. Both calls are safe to repeat. */
export interface RestCountdown {
  /** `sourceId` is the set that started the rest, if any. */
  show: (endsAt: Date, sourceId: string | null) => void;
  hide: () => void;
}

export interface RestState {
  endsAt: Date;
  totalS: number;
  /** The set whose tick started this rest, if any. */
  sourceId: string | null;
}

/** A running rest as it is kept on the phone, so it survives the app being closed. */
export interface SavedRest {
  endsAt: Date;
  totalS: number;
  sourceId: string | null;
  /** The scheduled alarm, so a rest restored after a restart can still cancel it. */
  alarmId: string | null;
  /** Whose rest it is: only that user gets it back after a restart. */
  userId: string | null;
}

/** Where the running rest is kept between app starts (see restStore). */
export interface RestStore {
  load: () => SavedRest | null;
  save: (rest: SavedRest | null) => void;
}

export interface RestTimer {
  /** Starts a rest; `sourceId` is the set that was ticked. */
  start: (seconds: number, sourceId?: string) => void;
  /** Stops the rest only if `sourceId` started it, e.g. when that set is unticked again. */
  stopIfFrom: (sourceId: string) => void;
  /** Adds (or with a negative value removes) time from a running rest. */
  adjust: (deltaS: number) => void;
  skip: () => void;
  get: () => RestState | null;
  /** Whole seconds left, rounded up; 0 when no rest is running. */
  remainingS: () => number;
  subscribe: (listener: () => void) => () => void;
  /**
   * Who is signed in (null when no one is). Call it when the app starts and
   * whenever that changes. A rest belongs to the user who started it:
   * - after the app was closed, the same user gets a still running rest back
   *   with the time it has left; a rest that ran out meanwhile is dropped;
   * - signing out, or another user signing in, stops it and cancels its alarm.
   */
  setUser: (userId: string | null) => void;
}

/**
 * `defer` runs the save of a skipped rest after the screen is updated (a timer in the app): the save makes
 * open screens read again, and the bar must be gone before that (#294).
 */
export function createRestTimer(deps: {
  now: () => Date;
  alarm: RestAlarm;
  countdown?: RestCountdown;
  store?: RestStore;
  defer?: (save: () => void) => void;
}): RestTimer {
  let state: RestState | null = null;
  let userId: string | null = null;
  /** False until the first setUser, so a signed-out start still clears an old rest. */
  let known = false;
  let alarmId: Promise<string | null> | null = null;
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((l) => l());
  // Keeping the rest is a bonus like the alarm: a failed save never stops the countdown.
  const persist = (rest: SavedRest | null) => {
    clearPending = false;
    try {
      deps.store?.save(rest);
    } catch (error) {
      log.warn('Could not keep the rest timer', { error, flow: 'restTimer', operation: 'persist' });
    }
  };

  /** A skipped rest is not removed from the store yet. A save in the meantime replaces it. */
  let clearPending = false;
  const clearNow = () => {
    if (clearPending) persist(null);
  };

  const cancelAlarm = () => {
    const pending = alarmId;
    alarmId = null;
    void pending?.then((id) => (id ? deps.alarm.cancel(id) : undefined)).catch(() => undefined);
  };
  const setEnd = (endsAt: Date, totalS: number, sourceId: string | null) => {
    cancelAlarm();
    const next = { endsAt, totalS, sourceId };
    state = next;
    persist({ ...next, alarmId: null, userId });
    // The alarm is a bonus: if the phone refuses it, the countdown on screen still runs.
    try {
      const pending = deps.alarm.schedule(endsAt).catch(() => null);
      alarmId = pending;
      void pending.then((id) => {
        // Only if this rest is still the one running.
        if (state !== next) return;
        if (id) persist({ ...next, alarmId: id, userId });
        // After the alarm, which asks for permission to notify at the first rest.
        deps.countdown?.show(endsAt, sourceId);
      });
    } catch {
      alarmId = null;
    }
    emit();
  };
  const remainingS = () =>
    state ? Math.max(0, Math.ceil((state.endsAt.getTime() - deps.now().getTime()) / 1000)) : 0;

  return {
    start: (seconds, sourceId) => setEnd(new Date(deps.now().getTime() + seconds * 1000), seconds, sourceId ?? null),
    stopIfFrom: (sourceId) => {
      if (state?.sourceId === sourceId) timerSkip();
    },
    adjust: (deltaS) => {
      if (!state || remainingS() === 0) return;
      const left = Math.max(0, remainingS() + deltaS);
      if (left === 0) return void timerSkip();
      setEnd(new Date(deps.now().getTime() + left * 1000), Math.max(state.totalS + deltaS, left), state.sourceId);
    },
    skip: () => timerSkip(),
    get: () => state,
    remainingS,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setUser: (next) => {
      if (known && next === userId) return;
      known = true;
      userId = next;
      // A rest in memory belongs to whoever was signed in when it started.
      if (state) return void timerSkip();
      clearNow(); // a rest that was just skipped must not come back
      let saved: SavedRest | null = null;
      try {
        saved = deps.store?.load() ?? null;
      } catch (error) {
        log.warn('Could not read the kept rest timer', { error, flow: 'restTimer', operation: 'load' });
      }
      if (!saved) return;
      if (next === null || saved.userId !== next || saved.endsAt.getTime() <= deps.now().getTime()) {
        // No one signed in, someone else's rest, or one that ran out: drop it and its alarm.
        deps.countdown?.hide();
        if (saved.alarmId) void deps.alarm.cancel(saved.alarmId).catch(() => undefined);
        return void persist(null);
      }
      state = { endsAt: saved.endsAt, totalS: saved.totalS, sourceId: saved.sourceId };
      alarmId = Promise.resolve(saved.alarmId);
      deps.countdown?.show(saved.endsAt, saved.sourceId);
      emit();
    },
  };

  function timerSkip() {
    cancelAlarm();
    deps.countdown?.hide();
    state = null;
    clearPending = true;
    emit();
    if (deps.defer) deps.defer(clearNow);
    else clearNow();
  }
}

/**
 * Finishes or discards the workout and stops the rest timer only once the
 * database has confirmed it. A failed end keeps the countdown running.
 */
export function endWorkoutAndStopRest<T>(end: () => Result<T>, timer: Pick<RestTimer, 'skip'>): Result<T> {
  const result = end();
  if (result.ok) timer.skip();
  return result;
}

/** Removes an exercise and stops the rest if one of its removed sets started it (#161). */
export function removeExerciseAndStopRest(
  remove: () => Result<string[]>,
  timer: Pick<RestTimer, 'stopIfFrom'>,
): Result<string[]> {
  const result = remove();
  if (result.ok) for (const setId of result.value) timer.stopIfFrom(setId);
  return result;
}
