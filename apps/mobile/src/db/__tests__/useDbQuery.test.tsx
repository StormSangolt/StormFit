import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { DbQueryPausedContext, reuseUnchanged, useDbQuery } from '@/db/useDbQuery';

// The app's SQLite change listener: the test plays the native side and reports changed rows.
let emit: (tableName: string) => void = () => undefined;
jest.mock('expo-sqlite', () => ({
  addDatabaseChangeListener: (listener: (e: { tableName: string }) => void) => {
    emit = (tableName) => listener({ tableName });
    return { remove: () => undefined };
  },
}));

/** A screen that shows what `read` returns. */
function Reader({
  read,
  tables,
  queryKey = 0,
}: {
  read: () => number;
  tables?: readonly string[];
  queryKey?: number;
}) {
  const value = useDbQuery(read, [queryKey], tables);
  return <Text>{`value ${value}`}</Text>;
}

/** A read of a stored value, counting how often the screen ran it. */
function storedValue(initial: number) {
  const data = { value: initial };
  const read = jest.fn(() => data.value);
  return { data, read, reads: () => read.mock.calls.length };
}

/** Rows one transaction changes, as SQLite reports them one by one. */
async function transaction(...tables: string[]) {
  await act(async () => {
    for (const t of tables) emit(t);
    jest.runOnlyPendingTimers();
  });
}

describe('reading the local database on a screen', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const screenFor = (paused: boolean, read: () => number, tables?: readonly string[], queryKey?: number) => (
    <DbQueryPausedContext.Provider value={paused}>
      <Reader read={read} tables={tables} queryKey={queryKey} />
    </DbQueryPausedContext.Provider>
  );

  it('Given no DB write during mount, when a screen opens, then read runs once instead of twice', async () => {
    const { read, reads } = storedValue(1);
    await render(screenFor(false, read));
    expect(reads()).toBe(1);
    expect(screen.getByText('value 1')).toBeTruthy();
  });

  it('Given query dependencies change after mount, when the screen re-renders with new deps, then read runs again', async () => {
    const { data, read, reads } = storedValue(1);
    const view = await render(screenFor(false, read, undefined, 1));
    expect(reads()).toBe(1);

    data.value = 2;
    await view.rerender(screenFor(false, read, undefined, 2));
    expect(reads()).toBe(2);
    expect(screen.getByText('value 2')).toBeTruthy();
  });

  it('Given a screen, when moving an exercise changes 10 rows, then the screen reads once, not 10 times', async () => {
    const { data, read, reads } = storedValue(1);
    await render(screenFor(false, read));
    const before = reads();
    data.value = 2;
    await transaction(...Array.from({ length: 5 }, () => ['workout_exercises', 'outbox']).flat());
    expect(reads() - before).toBe(1);
    expect(screen.getByText('value 2')).toBeTruthy();
  });

  it('Given a screen, when only the sync queue changes, then nothing is read again', async () => {
    const { read, reads } = storedValue(1);
    await render(screenFor(false, read));
    const before = reads();
    await transaction('outbox', 'outbox');
    expect(reads()).toBe(before);
  });

  it('Given a hidden tab, when sets change, then it does not read until it shows again, and then once', async () => {
    const { data, read, reads } = storedValue(1);
    const view = await render(screenFor(true, read));
    const before = reads();
    data.value = 2;
    await transaction('sets', 'outbox');
    await transaction('sets', 'outbox');
    expect(reads()).toBe(before);

    await view.rerender(screenFor(false, read));
    expect(reads() - before).toBe(1);
    expect(screen.getByText('value 2')).toBeTruthy();
  });

  it('Given a query watching only workouts, when sets change, then it does not re-read', async () => {
    const { data, read, reads } = storedValue(1);
    await render(screenFor(false, read, ['workouts']));
    const before = reads();
    data.value = 2;
    await transaction('sets', 'outbox');
    expect(reads()).toBe(before);

    await transaction('workouts', 'outbox');
    expect(reads() - before).toBe(1);
    expect(screen.getByText('value 2')).toBeTruthy();
  });

  it('Given a write happens between initial render and subscribing to DB changes (#180), when mount effect runs, then the screen catches the updated value without waiting for another change', async () => {
    let calls = 0;
    const read = jest.fn(() => {
      calls += 1;
      if (calls === 1) {
        // Simulate a SQLite write landing right after initial read, before the mount effect subscribes.
        emit('sets');
        return 1;
      }
      return 2;
    });
    await render(screenFor(false, read));
    expect(screen.getByText('value 2')).toBeTruthy();
  });

  it('Given a workout tree where one set changes (#180), when reuseUnchanged merges the new read, then unchanged sets and exercises keep their object identity while the changed set updates', () => {
    const t = new Date('2026-12-12T12:00:00.000Z');
    const prev = {
      id: 'w1',
      startedAt: t,
      exercises: [
        { id: 'e1', sets: [{ id: 's1', weightKg: 80, reps: 8 }, { id: 's2', weightKg: 80, reps: 8 }] },
        { id: 'e2', sets: [{ id: 's3', weightKg: 60, reps: 10 }] },
      ],
    };
    const next = {
      id: 'w1',
      startedAt: new Date(t.getTime()),
      exercises: [
        { id: 'e1', sets: [{ id: 's1', weightKg: 85, reps: 8 }, { id: 's2', weightKg: 80, reps: 8 }] },
        { id: 'e2', sets: [{ id: 's3', weightKg: 60, reps: 10 }] },
      ],
    };

    const merged = reuseUnchanged(prev, next);
    expect(merged).not.toBe(prev);
    expect(merged.startedAt).toBe(prev.startedAt);
    expect(merged.exercises[1]).toBe(prev.exercises[1]);
    expect(merged.exercises[0]!.sets[1]).toBe(prev.exercises[0]!.sets[1]);
    expect(merged.exercises[0]!.sets[0]).not.toBe(prev.exercises[0]!.sets[0]);
    expect(merged.exercises[0]!.sets[0]!.weightKg).toBe(85);
  });
});
