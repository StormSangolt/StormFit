/** The silent notification that counts down the rest on Android (#295). */
import { exercises, sets, workoutExercises, workouts } from '@/db/schema';
import { createRestCountdown, createRestTimer, exerciseNameOfSet, type NativeRestCountdown, type RestStore } from '@/modules/workout';
import { createTestDb } from '@/test/createTestDb';

const T0 = new Date('2026-12-10T17:00:00.000Z');
const at = (s: number) => new Date(T0.getTime() + s * 1000);
const flush = () => new Promise<void>((resolve) => setImmediate(() => resolve()));
const text = () => ({ title: 'Hvile', channelName: 'Nedtelling for hvile' });

function setup({ allowed = true, store }: { allowed?: boolean; store?: RestStore } = {}) {
  const calls: string[] = [];
  const timer = createRestTimer({
    now: () => T0,
    alarm: {
      schedule: () => {
        calls.push('alarm');
        return Promise.resolve(allowed ? 'alarm-1' : null);
      },
      cancel: () => Promise.resolve(),
    },
    countdown: {
      show: (endsAt) => calls.push(`show ${(endsAt.getTime() - T0.getTime()) / 1000}`),
      hide: () => calls.push('hide'),
    },
    ...(store ? { store } : {}),
  });
  return { timer, calls };
}

describe('rest countdown notification (#295)', () => {
  it('Given a set is ticked, when the rest starts, then the countdown is shown after the alarm has asked for permission', async () => {
    const { timer, calls } = setup();
    timer.start(90);
    await flush();
    expect(calls).toEqual(['alarm', 'show 90']);
  });

  it('Given a running rest, when it is adjusted and then skipped, then the countdown follows and goes away', async () => {
    const { timer, calls } = setup();
    timer.start(90);
    await flush();
    timer.adjust(15);
    await flush();
    timer.skip();
    expect(calls.filter((c) => c !== 'alarm')).toEqual(['show 90', 'show 105', 'hide']);
  });

  it('Given the rest is skipped before the alarm is ready, then no countdown is left behind', async () => {
    const { timer, calls } = setup();
    timer.start(90);
    timer.skip();
    await flush();
    expect(calls).toEqual(['alarm', 'hide']);
  });

  it('Given the app was closed during a rest, when the same user is back, then the countdown is shown with the time left', () => {
    const saved = { endsAt: at(40), totalS: 90, sourceId: null, alarmId: 'alarm-1', userId: 'u1' };
    const { timer, calls } = setup({ store: { load: () => saved, save: () => undefined } });
    timer.setUser('u1');
    expect(calls).toEqual(['show 40']);
    timer.setUser(null);
    expect(calls).toEqual(['show 40', 'hide']);
  });

  it('Given the app was closed during a rest, when someone else signs in, then the old countdown goes away', () => {
    const saved = { endsAt: at(40), totalS: 90, sourceId: null, alarmId: 'alarm-1', userId: 'u1' };
    const { timer, calls } = setup({ store: { load: () => saved, save: () => undefined } });
    timer.setUser('u2');
    expect(calls).toEqual(['hide']);
  });

  it('Given the alert is turned off in settings, then no countdown is shown', () => {
    const native: jest.Mocked<NativeRestCountdown> = { show: jest.fn(), hide: jest.fn() };
    createRestCountdown(native, text, () => false).show(at(90), null);
    expect(native.show).not.toHaveBeenCalled();
    // One that is already there goes away, so it never shows an old time.
    expect(native.hide).toHaveBeenCalledTimes(1);
    createRestCountdown(native, text, () => true).show(at(90), null);
    expect(native.show).toHaveBeenCalledWith(at(90).getTime(), 'Hvile', 'Nedtelling for hvile');
  });

  it('Given an app without the native module, or one that fails, then the rest is not disturbed', () => {
    const missing = createRestCountdown(null, text, () => true);
    const broken = createRestCountdown(
      { show: () => { throw new Error('no'); }, hide: () => { throw new Error('no'); } },
      text,
      () => true,
    );
    for (const countdown of [missing, broken]) {
      expect(() => { countdown.show(at(90), null); countdown.hide(); }).not.toThrow();
    }
  });

  it('Given a set in the workout, then the countdown can name its exercise', async () => {
    const db = await createTestDb();
    db.insert(exercises).values({ id: 'e1', name: 'Front Squat', type: 'weight_reps', updatedAt: T0 }).run();
    db.insert(workouts).values({ id: 'w1', userId: 'u1', startedAt: T0, updatedAt: T0 }).run();
    db.insert(workoutExercises).values({ id: 'we1', workoutId: 'w1', exerciseId: 'e1', position: 0, updatedAt: T0 }).run();
    db.insert(sets).values({ id: 's1', workoutExerciseId: 'we1', position: 0, updatedAt: T0 }).run();
    expect(exerciseNameOfSet(db, 's1')).toBe('Front Squat');
    expect(exerciseNameOfSet(db, 'gone')).toBeNull();
  });
});
