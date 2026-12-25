import { act, renderHook } from '@testing-library/react-native';
import type { ComponentRef } from 'react';
import type { View } from 'react-native';

import type { AppDb } from '@/db';
import { exercises } from '@/db/schema';
import {
  addExercisesToWorkout,
  anchorTop,
  dragScrollBounds,
  dragScrollSpeed,
  dropIndex,
  finishWorkout,
  grabOffset,
  planDrop,
  rowOffset,
  moveItem,
  shiftFor,
  getWorkoutView,
  moveExercise,
  type RepositoryDeps,
  updateSet,
  useExerciseDrag,
  WORKOUT_ERRORS,
} from '@/modules/workout';
import { readOutbox } from '@/modules/sync';
import { createTestDb } from '@/test/createTestDb';
import { startEmptyWorkout } from '@/test/workouts';

const USER = '00000000-0000-4000-8000-000000000001';
const OTHER_USER = '00000000-0000-4000-8000-000000000002';
const BENCH = 'f0000000-0000-4000-8000-000000000001';
const SQUAT = 'f0000000-0000-4000-8000-000000000002';
const T0 = new Date('2026-12-10T17:00:00.000Z');

function sequentialIds(): () => string {
  let n = 0;
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
}

describe('1.9 reorder exercises', () => {
  let db: AppDb;
  let deps: RepositoryDeps;
  let workoutId: string;
  const names = () => getWorkoutView(db, workoutId)!.exercises.map((e) => e.name);

  beforeEach(async () => {
    db = await createTestDb();
    deps = { db, now: () => T0, newId: sequentialIds() };
    db.insert(exercises)
      .values([
        { id: BENCH, name: 'Bench Press (Barbell)', type: 'weight_reps' },
        { id: SQUAT, name: 'Squat (Barbell)', type: 'weight_reps' },
      ])
      .run();
    workoutId = startEmptyWorkout(deps, USER);
    addExercisesToWorkout(deps, USER, workoutId, [BENCH, SQUAT]);
  });

  it('Given bench then squat, when I move squat to the top and reopen the app, then squat is on top with its sets', () => {
    const squat = getWorkoutView(db, workoutId)!.exercises[1]!;
    updateSet(deps, squat.sets[0]!.id, { weightKg: 120, reps: 3 }, true);

    expect(moveExercise(deps, USER, squat.id, 0)).toMatchObject({ ok: true });

    // Reopen: read everything back from the database.
    const view = getWorkoutView(db, workoutId)!;
    expect(view.exercises.map((e) => [e.position, e.name])).toEqual([
      [0, 'Squat (Barbell)'],
      [1, 'Bench Press (Barbell)'],
    ]);
    expect(view.exercises[0]!.sets[0]).toMatchObject({ weightKg: 120, reps: 3 });
  });

  it('does nothing past the ends or onto its own place', () => {
    const [bench, squat] = getWorkoutView(db, workoutId)!.exercises;
    expect(moveExercise(deps, USER, bench!.id, -1)).toEqual({ ok: false, code: WORKOUT_ERRORS.cannotMove.code });
    expect(moveExercise(deps, USER, squat!.id, 2)).toEqual({ ok: false, code: WORKOUT_ERRORS.cannotMove.code });
    expect(moveExercise(deps, USER, squat!.id, 1)).toEqual({ ok: true });
    expect(names()).toEqual(['Bench Press (Barbell)', 'Squat (Barbell)']);
  });

  it('Given a finished workout, when a stale screen moves an exercise, then the order and the outbox stay unchanged (review finding)', () => {
    const squat = getWorkoutView(db, workoutId)!.exercises[1]!;
    updateSet(deps, squat.sets[0]!.id, { weightKg: 120, reps: 3 }, true);
    finishWorkout(deps, USER, workoutId);
    const queued = readOutbox(db).length;

    const bench = getWorkoutView(db, workoutId)!.exercises[0]!;
    expect(moveExercise(deps, USER, bench.id, 0)).toEqual({ ok: false, code: WORKOUT_ERRORS.exerciseNotFound.code });
    expect(readOutbox(db)).toHaveLength(queued);
  });

  it("does not reorder another user's workout", () => {
    const squat = getWorkoutView(db, workoutId)!.exercises[1]!;
    expect(moveExercise(deps, OTHER_USER, squat.id, 0)).toEqual({ ok: false, code: WORKOUT_ERRORS.exerciseNotFound.code });
    expect(names()).toEqual(['Bench Press (Barbell)', 'Squat (Barbell)']);
  });
});

describe('dragging a row', () => {
  it('moves an item to its new place', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
  });

  it('lands on the row it is dragged over, clamped to the list', () => {
    expect(dropIndex(2, -64 * 2, 64, 4)).toBe(0);
    expect(dropIndex(2, -20, 64, 4)).toBe(2);
    expect(dropIndex(2, 40, 64, 4)).toBe(3);
    expect(dropIndex(0, -500, 64, 4)).toBe(0);
    expect(dropIndex(0, 5000, 64, 4)).toBe(3);
  });

  it('Given a drag past another exercise, when the gesture is cancelled, then nothing is saved (review finding)', () => {
    expect(planDrop(3, -64 * 2, 64, 4, true)).toBeNull();
    expect(planDrop(3, -64 * 2, 64, 4, false)).toBe(1);
    expect(planDrop(3, 10, 64, 4, false)).toBeNull();
  });

  it('Given a drop of row 3 on row 1, when the layer fades out, then no row moves (review finding)', () => {
    const before = ['a', 'b', 'c', 'd'];
    const after = moveItem(before, 3, 1);
    const draggedAt = (id: string) => rowOffset(before.indexOf(id), 3, 3, 1);
    const restingAt = (id: string) => rowOffset(after.indexOf(id), 3, -1, -1);
    for (const id of ['a', 'b', 'c']) expect(restingAt(id)).toBe(draggedAt(id));
    // The dropped row snaps to its new slot, two rows up.
    expect(restingAt('d')).toBe(-2);
  });

  it('Given a drag of row 3 over row 1, when the gesture is cancelled, then every row fades out in its original slot', () => {
    // Cancelled: the order is unchanged and the drag is cleared (held = -1).
    expect([0, 1, 2, 3].map((i) => rowOffset(i, 3, -1, -1))).toEqual([-3, -2, -1, 0]);
    // Rows never share a slot, so names can't stack into one clump.
    const slots = [0, 1, 2, 3].map((i) => rowOffset(i, 3, -1, -1));
    expect(new Set(slots).size).toBe(4);
  });

  it('Given a finger grab, when the overlay anchor is computed, then the row center keeps the same offset from the finger at every overlay top', () => {
    // Grabbed at the row center: same as the old ROW_HEIGHT / 2 formula (top = finger - overlayTop - 24).
    expect(anchorTop(300, 40, 0)).toBe(236);
    // Grabbed 12 px above the row center: the center stays 12 px below the finger.
    expect(anchorTop(300, 40, 12)).toBe(248);
    // Grabbed 8 px below the row center: the center stays 8 px above the finger.
    expect(anchorTop(300, 40, -8)).toBe(228);
    // With a 24 px status bar above the overlay, the window coordinate offset is subtracted.
    expect(anchorTop(300, 64, 0)).toBe(212);
    // Unmeasured handle falls back to 0 instead of shifting by -touchY.
    expect(grabOffset(0, 14)).toBe(0);
    expect(grabOffset(36, 10)).toBe(8);
  });

  it('Given a stale overlayTop after modal presentation, when drag starts, then overlay and handle are re-measured in window coordinates', async () => {
    const { result } = await renderHook(() => useExerciseDrag([{ id: 'a', name: 'Bench' }], jest.fn()));
    // Stale value captured mid-modal animation.
    result.current.overlayTop.set(420);
    result.current.overlayRef.current = {
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, 100, 390, 700),
    } as unknown as ComponentRef<typeof View>;
    const handleView = {
      measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(320, 260, 36, 40),
    } as unknown as ComponentRef<typeof View>;

    await act(() => {
      // Even if RNGH absoluteY had a status-bar/content offset (e.g. 310), handle+overlay measureInWindow wins.
      result.current.start(0, 310, 0, handleView);
    });

    expect(result.current.overlayTop.get()).toBe(100);
    // Handle center is 260 + 40/2 = 280; relative to overlayTop 100 that is 180; minus ROW_HEIGHT/2 (24) = 156.
    expect(result.current.anchorY.get()).toBe(156);
  });

  it('moves the rows in between one step to make room', () => {
    // Dragging row 3 up to 1: rows 1 and 2 move down, row 0 stays.
    expect([0, 1, 2, 3].map((i) => shiftFor(i, 3, 1))).toEqual([0, 1, 1, 0]);
    // Dragging row 0 down to 2: rows 1 and 2 move up.
    expect([0, 1, 2, 3].map((i) => shiftFor(i, 0, 2))).toEqual([0, -1, -1, 0]);
  });

  it('Given a drag that just ended, when a new drag starts before the fade-out finishes, then the old timer does not clear order', async () => {
    const items = [
      { id: 'a', name: 'Bench' },
      { id: 'b', name: 'Squat' },
    ];
    const { result } = await renderHook(() => useExerciseDrag(items, jest.fn()));
    jest.useFakeTimers();
    try {
      await act(() => {
        result.current.start(0, 100, 0);
      });
      await act(() => {
        result.current.end(0, 0, true);
      });
      expect(result.current.order).not.toBeNull();

      // Start a second drag before the first fade-out timeout fires.
      await act(() => {
        jest.advanceTimersByTime(100);
        result.current.start(1, 160, 0);
      });
      await act(() => {
        jest.advanceTimersByTime(500);
      });

      expect(result.current.dragging).toBe(true);
      expect(result.current.order).toEqual(items);
    } finally {
      jest.useRealTimers();
    }
  });

  it('Given a drag that just ended, when the hook unmounts before the fade-out finishes, then the timer is cleared', async () => {
    const { result, unmount } = await renderHook(() => useExerciseDrag([{ id: 'a', name: 'Bench' }], jest.fn()));
    jest.useFakeTimers();
    const clearTimeoutSpy = jest.spyOn(globalThis, 'clearTimeout');
    try {
      await act(() => {
        result.current.start(0, 100, 0);
      });
      await act(() => {
        result.current.end(0, 0, true);
      });
      clearTimeoutSpy.mockClear();
      await unmount();

      expect(clearTimeoutSpy).toHaveBeenCalledTimes(1);
      await act(() => {
        jest.advanceTimersByTime(500);
      });
    } finally {
      clearTimeoutSpy.mockRestore();
      jest.useRealTimers();
    }
  });

  describe('scrolling near the edge', () => {
    const items = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: `Exercise ${i}` }));
    const view = (y: number, h: number) =>
      ({
        measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => cb(0, y, 390, h),
      }) as unknown as ComponentRef<typeof View>;

    /** Grabs row `index` with its center at `y` in a 700 high overlay, with fake frames. */
    async function grab(index: number, y: number) {
      const onMove = jest.fn();
      const hook = await renderHook(() => useExerciseDrag(items, onMove));
      jest.useFakeTimers();
      hook.result.current.overlayRef.current = view(0, 700);
      await act(() => hook.result.current.start(index, y, 0, view(y - 20, 40)));
      return { ...hook, onMove, drag: () => hook.result.current };
    }
    const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

    afterEach(() => jest.useRealTimers());

    it('Given more exercises below the screen, when I drag to the bottom and hold, then the list scrolls to its end and the exercise lands last', async () => {
      const { drag, onMove } = await grab(2, 640);
      await act(() => drag().update(2, 30));
      await wait(500);
      const soon = drag().scrollY.get();
      expect(soon).toBeGreaterThan(0);
      await wait(5000);
      expect(drag().scrollY.get()).toBeGreaterThan(soon);
      expect(drag().target.get()).toBe(11);
      // Stopped at the end, with the last row one row above the bottom edge.
      const atEnd = drag().scrollY.get();
      expect(616 + (12 - 2) * 56 - atEnd).toBe(700 - 56);
      await wait(500);
      expect(drag().scrollY.get()).toBe(atEnd);
      await act(() => drag().end(2, 30, false));
      expect(onMove).toHaveBeenCalledWith('2', 11);
    });

    it('Given more exercises above the screen, when I drag to the top and hold, then the exercise can land first', async () => {
      const { drag, onMove } = await grab(9, 60);
      await act(() => drag().update(9, -20));
      await wait(5000);
      await act(() => drag().end(9, -20, false));
      expect(onMove).toHaveBeenCalledWith('9', 0);
    });

    it('Given the list has scrolled down, when it gets taller and I drag up, then it scrolls back without a jump', async () => {
      const { drag } = await grab(2, 640);
      await act(() => drag().update(2, 30));
      await wait(5000);
      const before = drag().scrollY.get();
      drag().overlayHeight.set(1000); // the end of the list is now closer than `before`
      await act(() => drag().update(2, -600));
      await wait(50);
      const after = drag().scrollY.get();
      expect(after).toBeLessThan(before);
      expect(before - after).toBeLessThan(40);
    });

    it('Given I grab an exercise near the bottom, when I hold still or drag up, then the list does not scroll', async () => {
      const { drag } = await grab(2, 660);
      await act(() => drag().update(2, 3));
      await wait(500);
      await act(() => drag().update(2, -40));
      await wait(500);
      expect(drag().scrollY.get()).toBe(0);
    });

    it('Given the list scrolls, when I move away from the edge, let go or the screen closes, then it stops', async () => {
      const { drag, unmount } = await grab(2, 640);
      await act(() => drag().update(2, 30));
      await wait(300);
      await act(() => drag().update(2, -200));
      await wait(50);
      const stopped = drag().scrollY.get();
      await wait(500);
      expect(drag().scrollY.get()).toBe(stopped);

      await act(() => drag().update(2, 30));
      await wait(100);
      await act(() => drag().end(2, 30, true));
      const released = drag().scrollY.get();
      await wait(1000);
      expect(drag().scrollY.get()).toBe(released);

      await act(() => drag().start(2, 640, 0, view(620, 40)));
      expect(drag().scrollY.get()).toBe(0);
      await act(() => drag().update(2, 30));
      await wait(100);
      const { scrollY } = drag();
      const closed = scrollY.get();
      expect(closed).toBeGreaterThan(0);
      await unmount();
      await wait(500);
      expect(scrollY.get()).toBe(closed);
    });

    it('scrolls faster closer to the edge, and only when rows are out of sight', () => {
      expect(dragScrollSpeed(350, 700, 100)).toBe(0);
      expect(dragScrollSpeed(690, 700, 100)).toBeGreaterThan(dragScrollSpeed(630, 700, 100));
      expect(dragScrollSpeed(10, 700, -100)).toBeLessThan(dragScrollSpeed(70, 700, -100));
      // A new routine's low list has no room for the zones.
      expect(dragScrollSpeed(200, 210, 100)).toBe(0);
      // Three rows in the middle of the screen: nothing to scroll to.
      expect(dragScrollBounds(300, 1, 3, 56, 700)).toEqual({ min: 0, max: 0 });
    });
  });
});
