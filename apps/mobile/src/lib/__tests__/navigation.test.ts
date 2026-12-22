import { router } from 'expo-router';

import {
  closeRoute,
  createBackGuard,
  createPushGuard,
  navPressProps,
  openRoute,
  prefetchRoute,
  PUSH_COOLDOWN_MS,
  resetNavigationGuard,
  safeBack,
  safePush,
} from '@/lib/navigation';

describe('navigation helpers (#401)', () => {
  afterEach(() => {
    resetNavigationGuard();
  });

  test('Given rapid taps on the same or different targets within cooldown, when push is called twice, then only the first navigation runs', () => {
    let clock = 10_000;
    const pushed: unknown[] = [];
    const guard = createPushGuard((href) => pushed.push(href), PUSH_COOLDOWN_MS, () => clock);

    expect(guard.push('/calendar')).toBe(true);
    // Double-tap on the same target 50 ms later is ignored.
    clock += 50;
    expect(guard.push('/calendar')).toBe(false);
    // Rapid tap on another widget (Settings) 150 ms after the first push is also ignored.
    clock += 100;
    expect(guard.push('/settings')).toBe(false);

    expect(pushed).toEqual(['/calendar']);
  });

  test('Given a push after the cooldown expires, when push is called again, then navigation runs normally', () => {
    let clock = 10_000;
    const pushed: unknown[] = [];
    const guard = createPushGuard((href) => pushed.push(href), PUSH_COOLDOWN_MS, () => clock);

    expect(guard.push('/calendar')).toBe(true);
    clock += PUSH_COOLDOWN_MS - 1;
    expect(guard.push('/settings')).toBe(false);
    clock += 1;
    expect(guard.push('/settings')).toBe(true);

    expect(pushed).toEqual(['/calendar', '/settings']);
  });

  test('Given the system clock moves backwards, when push is called, then navigation is not permanently stuck', () => {
    let clock = 10_000;
    const pushed: unknown[] = [];
    const guard = createPushGuard((href) => pushed.push(href), PUSH_COOLDOWN_MS, () => clock);

    expect(guard.push('/calendar')).toBe(true);
    clock = 5_000;
    expect(guard.push('/settings')).toBe(true);
    expect(pushed).toEqual(['/calendar', '/settings']);
  });

  test('Given safePush followed immediately by safeBack, when another push runs right after backing out, then the push is not blocked', () => {
    const pushSpy = jest.spyOn(router, 'push').mockImplementation(jest.fn());
    const backSpy = jest.spyOn(router, 'back').mockImplementation(jest.fn());
    try {
      expect(safePush('/calendar')).toBe(true);
      expect(safePush('/settings')).toBe(false);
      expect(pushSpy).toHaveBeenCalledTimes(1);

      safeBack();
      expect(backSpy).toHaveBeenCalledTimes(1);

      // Backing out immediately unlocks the next push.
      expect(safePush('/settings')).toBe(true);
      expect(pushSpy).toHaveBeenCalledTimes(2);
      expect(pushSpy).toHaveBeenLastCalledWith('/settings');
    } finally {
      pushSpy.mockRestore();
      backSpy.mockRestore();
    }
  });

  test('Given a tap 340 ms after a push, when push is called, then it is still ignored (issue window is 350 ms)', () => {
    let clock = 10_000;
    const pushed: unknown[] = [];
    const guard = createPushGuard((href) => pushed.push(href), PUSH_COOLDOWN_MS, () => clock);

    guard.push('/calendar');
    clock += 340;
    expect(guard.push('/settings')).toBe(false);
    expect(pushed).toEqual(['/calendar']);
  });

  test('Given a push just happened, when an action that already ran opens its route, then the route opens and a following tap is still ignored', () => {
    const pushSpy = jest.spyOn(router, 'push').mockImplementation(jest.fn());
    try {
      expect(safePush('/calendar')).toBe(true);
      openRoute('/workout/active');
      expect(pushSpy).toHaveBeenCalledTimes(2);
      expect(pushSpy).toHaveBeenLastCalledWith('/workout/active');
      expect(safePush('/settings')).toBe(false);
      // A double-tap on the same start action opens the workout screen once.
      openRoute('/workout/active');
      expect(pushSpy).toHaveBeenCalledTimes(2);
    } finally {
      pushSpy.mockRestore();
    }
  });

  test('Given two different routes after the cooldown with a back in between, when each is pushed, then both open', () => {
    let clock = 10_000;
    const pushed: unknown[] = [];
    const guard = createPushGuard((href) => pushed.push(href), PUSH_COOLDOWN_MS, () => clock);

    expect(guard.push('/calendar')).toBe(true);
    clock += PUSH_COOLDOWN_MS;
    expect(guard.push('/settings')).toBe(true);
    guard.reset();
    expect(guard.push('/stats')).toBe(true);
    expect(pushed).toEqual(['/calendar', '/settings', '/stats']);
  });

  test('Given navPressProps for a route, when pressed in then pressed, then it prefetches on press-in and safely pushes on press', () => {
    const pushSpy = jest.spyOn(router, 'push').mockImplementation(jest.fn());
    const prefetchSpy = jest.spyOn(router, 'prefetch').mockImplementation(jest.fn());
    try {
      const props = navPressProps('/calendar');
      props.onPressIn();
      expect(prefetchSpy).toHaveBeenCalledTimes(1);
      expect(prefetchSpy).toHaveBeenCalledWith('/calendar');

      props.onPress();
      props.onPress();
      expect(pushSpy).toHaveBeenCalledTimes(1);
      expect(pushSpy).toHaveBeenCalledWith('/calendar');
    } finally {
      pushSpy.mockRestore();
      prefetchSpy.mockRestore();
    }
  });

  test('Given router.prefetch throws when not mounted, when prefetchRoute is called, then it fails silently', () => {
    const prefetchSpy = jest.spyOn(router, 'prefetch').mockImplementation(() => {
      throw new Error('router not ready');
    });
    try {
      expect(() => prefetchRoute('/settings')).not.toThrow();
    } finally {
      prefetchSpy.mockRestore();
    }
  });

  test('Given a double-tap on back within the cooldown, when back is called twice, then only one screen is left', () => {
    let clock = 10_000;
    const backFn = jest.fn();
    const guard = createBackGuard(backFn, PUSH_COOLDOWN_MS, () => clock);

    expect(guard.back()).toBe(true);
    clock += PUSH_COOLDOWN_MS - 1;
    expect(guard.back()).toBe(false);
    expect(backFn).toHaveBeenCalledTimes(1);

    clock += 1;
    expect(guard.back()).toBe(true);
    expect(backFn).toHaveBeenCalledTimes(2);
  });

  test('Given a back and then a new screen, when back is tapped right away, then the cooldown is reset and it goes back', () => {
    const pushSpy = jest.spyOn(router, 'push').mockImplementation(jest.fn());
    const backSpy = jest.spyOn(router, 'back').mockImplementation(jest.fn());
    try {
      expect(safeBack()).toBe(true);
      expect(safePush('/calendar')).toBe(true);
      expect(safeBack()).toBe(true);
      openRoute('/workout/active');
      expect(safeBack()).toBe(true);
      expect(backSpy).toHaveBeenCalledTimes(3);
    } finally {
      pushSpy.mockRestore();
      backSpy.mockRestore();
    }
  });

  test('Given a back just ran, when a screen closes itself because its content is gone, then it is not dropped', () => {
    const backSpy = jest.spyOn(router, 'back').mockImplementation(jest.fn());
    try {
      safeBack();
      closeRoute();
      expect(backSpy).toHaveBeenCalledTimes(2);
      // A tap right after the automatic close does not skip one more screen.
      expect(safeBack()).toBe(false);
      expect(backSpy).toHaveBeenCalledTimes(2);
    } finally {
      backSpy.mockRestore();
    }
  });
});
