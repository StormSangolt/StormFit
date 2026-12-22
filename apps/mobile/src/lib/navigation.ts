import { router } from 'expo-router';

/**
 * Guarding stack pushes for 350 ms (the #401 acceptance window) prevents rapid double-taps (or tapping two widgets
 * in quick succession, e.g. Calendar and Settings) from stacking two screens at once.
 * `safeBack` has the same cooldown so a double-tap goes back only one screen (#73). Each direction resets the
 * other's guard, so backing out and opening a new screen, or the reverse, feels instant.
 */
export const PUSH_COOLDOWN_MS = 350;

export type PushArgs = Parameters<typeof router.push>;
export type BackArgs = Parameters<typeof router.back>;

export interface PushGuard {
  push: (...args: PushArgs) => boolean;
  /** Pushes even inside the cooldown unless it is the same route again (a double-tap); for navigation that follows an action that already ran. */
  open: (...args: PushArgs) => void;
  reset: () => void;
}

export function createPushGuard(
  pushFn: (...args: PushArgs) => void,
  cooldownMs: number = PUSH_COOLDOWN_MS,
  now: () => number = () => Date.now(),
): PushGuard {
  let lastPushAt = -Infinity;
  let lastKey = '';

  return {
    push(...args) {
      const current = now();
      if (current >= lastPushAt && current - lastPushAt < cooldownMs) return false;
      lastPushAt = current;
      lastKey = JSON.stringify(args);
      pushFn(...args);
      return true;
    },
    open(...args) {
      const current = now();
      const key = JSON.stringify(args);
      if (current >= lastPushAt && current - lastPushAt < cooldownMs && key === lastKey) return;
      lastPushAt = current;
      lastKey = key;
      pushFn(...args);
    },
    reset() {
      lastPushAt = -Infinity;
      lastKey = '';
    },
  };
}

export interface BackGuard {
  back: (...args: BackArgs) => boolean;
  /** Goes back even inside the cooldown; for a screen that closes itself because its content is gone. */
  close: (...args: BackArgs) => void;
  reset: () => void;
}

export function createBackGuard(
  backFn: (...args: BackArgs) => void,
  cooldownMs: number = PUSH_COOLDOWN_MS,
  now: () => number = () => Date.now(),
): BackGuard {
  let lastBackAt = -Infinity;

  const close = (...args: BackArgs) => {
    lastBackAt = now();
    backFn(...args);
  };

  return {
    back(...args) {
      const current = now();
      if (current >= lastBackAt && current - lastBackAt < cooldownMs) return false;
      close(...args);
      return true;
    },
    close,
    reset() {
      lastBackAt = -Infinity;
    },
  };
}

const defaultBackGuard = createBackGuard((...args) => {
  defaultGuard.reset();
  router.back(...args);
});

const defaultGuard: PushGuard = createPushGuard((...args) => {
  defaultBackGuard.reset();
  router.push(...args);
});

/**
 * Navigates via `router.push` while ignoring rapid repeat pushes within `PUSH_COOLDOWN_MS`.
 * Returns `true` when navigation ran, `false` when suppressed by the cooldown.
 */
export function safePush(...args: PushArgs): boolean {
  return defaultGuard.push(...args);
}

/**
 * Opens a route that must not be dropped, e.g. the workout screen right after the workout was created.
 * Taps should use `safePush`; this skips only a repeat of the same route inside the cooldown and starts a new cooldown.
 */
export function openRoute(...args: PushArgs): void {
  defaultGuard.open(...args);
}

/**
 * Navigates back and immediately clears the push cooldown so backing out and
 * tapping another button right away is never blocked. Repeat calls within
 * `PUSH_COOLDOWN_MS` are ignored; returns `false` when suppressed.
 */
export function safeBack(...args: BackArgs): boolean {
  return defaultBackGuard.back(...args);
}

/**
 * Goes back without the cooldown, e.g. when the shown routine or workout no longer exists; a dropped call
 * would leave an empty screen. Taps should use `safeBack`.
 */
export function closeRoute(...args: BackArgs): void {
  defaultBackGuard.close(...args);
}

/**
 * Hints Expo Router to warm up a destination route (typically called on `onPressIn`
 * so the route prepares while the finger is still down). Silently no-ops if unavailable.
 */
export function prefetchRoute(href: PushArgs[0]): void {
  try {
    router.prefetch?.(href);
  } catch {
    // Prefetch is purely an optimization; never fail user interaction if router isn't ready.
  }
}

/**
 * Reusable Pressable props bundle for navigation buttons: warms up the destination on
 * finger-down (`onPressIn`) and pushes safely with double-tap protection on release (`onPress`).
 */
export function navPressProps(href: PushArgs[0]): {
  onPressIn: () => void;
  onPress: () => void;
} {
  return {
    onPressIn: () => prefetchRoute(href),
    onPress: () => {
      safePush(href);
    },
  };
}

/** Resets the shared push and back cooldowns (for deterministic tests). */
export function resetNavigationGuard(): void {
  defaultGuard.reset();
  defaultBackGuard.reset();
}
