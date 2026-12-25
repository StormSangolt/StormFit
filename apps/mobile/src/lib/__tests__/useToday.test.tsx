import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

import { msUntilNextLocalDay, useToday } from '@/lib/useToday';

const EVENING = new Date(2026, 11, 15, 23, 58, 0, 0);
const NEXT_MORNING = new Date(2026, 11, 16, 7, 30, 0, 0);
const FIXED = new Date(2026, 4, 31, 12, 0, 0, 0);

describe('useToday rolls over at midnight', () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('Given 23:58, when the time to the next day is computed, then it ends just after local midnight', () => {
    expect(msUntilNextLocalDay(EVENING)).toBe((2 * 60 + 1) * 1000);
  });

  test('Given the screen open at 23:58, when local midnight passes, then today moves to the new day', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(EVENING);
    const { result } = await renderHook(() => useToday());
    expect(result.current.getDate()).toBe(15);

    await act(async () => {
      jest.advanceTimersByTime(3 * 60 * 1000);
    });

    expect(result.current.getDate()).toBe(16);
  });

  test('Given the app in the background overnight, when it becomes active again, then today moves to the new day', async () => {
    let listener: ((state: AppStateStatus) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, next) => {
      listener = next;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    jest.useFakeTimers();
    jest.setSystemTime(EVENING);
    const { result } = await renderHook(() => useToday());
    const before = result.current;

    jest.setSystemTime(NEXT_MORNING);
    await act(async () => listener?.('active'));

    expect(result.current).not.toBe(before);
    expect(result.current.getDate()).toBe(16);
  });

  test('Given the same day, when the app becomes active, then today keeps the same object so ranges do not re-query', async () => {
    let listener: ((state: AppStateStatus) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, next) => {
      listener = next;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    jest.useFakeTimers();
    jest.setSystemTime(EVENING);
    const { result } = await renderHook(() => useToday());
    const before = result.current;

    jest.setSystemTime(new Date(2026, 11, 15, 23, 59, 0, 0));
    await act(async () => listener?.('active'));

    expect(result.current).toBe(before);
  });

  test('Given an injected today, when the hook runs, then it returns it and starts no listener', async () => {
    const add = jest.spyOn(AppState, 'addEventListener');
    add.mockClear();
    const { result } = await renderHook(() => useToday(FIXED));

    expect(result.current).toBe(FIXED);
    expect(add).not.toHaveBeenCalled();
  });

  test('Given a custom clock function, when local midnight passes, then today reads the new date from the clock', async () => {
    jest.useFakeTimers();
    let clock = EVENING;
    const { result } = await renderHook(() => useToday(undefined, () => clock));
    expect(result.current.getDate()).toBe(15);

    clock = new Date(2026, 11, 16, 0, 0, 2, 0);
    await act(async () => {
      jest.advanceTimersByTime(3 * 60 * 1000);
    });

    expect(result.current.getDate()).toBe(16);
  });
});
