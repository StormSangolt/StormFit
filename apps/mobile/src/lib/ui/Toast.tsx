/** Non-blocking toast banner shown on both iOS and Android, including over modals (#301). */
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { FullWindowOverlay } from 'react-native-screens';

import { radius, spacing, useTheme } from '@/lib/theme';

import { LIST_ENTERING, LIST_EXITING } from './motion';
import { useSafeInsets } from './safeArea';
import { Text } from './Text';

/** How long a toast stays on screen before disappearing on its own. */
export const TOAST_DURATION_MS = 3500;

interface ToastItem {
  id: number;
  message: string;
}

let nextId = 0;
let activeToast: ToastItem | null = null;
let dismissTimer: ReturnType<typeof setTimeout> | null = null;
// Stack of mounted ToastHosts; only the topmost host renders, so a Modal host on Android takes over cleanly without duplicates.
const hosts: (() => void)[] = [];

function emit() {
  for (const host of hosts) host();
}

/** Shows a short message that disappears on its own without blocking the user. */
export function showToast(message: string) {
  if (dismissTimer !== null) clearTimeout(dismissTimer);
  activeToast = { id: ++nextId, message };
  // `accessibilityLiveRegion` is Android only; VoiceOver has to be told.
  if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
  dismissTimer = setTimeout(() => {
    dismissTimer = null;
    activeToast = null;
    emit();
  }, TOAST_DURATION_MS);
  emit();
}

/** Clears any visible toast immediately (mainly for tests). */
export function clearToast() {
  if (dismissTimer !== null) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
  if (!activeToast) return;
  activeToast = null;
  emit();
}

/**
 * Mount once at the app root. On iOS, `FullWindowOverlay` renders above native modal routes and
 * React Native `Modal`s without intercepting touches.
 */
export function ToastHost() {
  const { colors, scheme } = useTheme();
  const insets = useSafeInsets();
  const [, setTick] = useState(0);
  const [listener] = useState(() => () => setTick((n) => n + 1));

  useEffect(() => {
    hosts.push(listener);
    emit();
    return () => {
      const idx = hosts.lastIndexOf(listener);
      if (idx >= 0) hosts.splice(idx, 1);
      emit();
    };
  }, [listener]);

  const isTopHost = hosts.length > 0 && hosts[hosts.length - 1] === listener;
  const toast = isTopHost ? activeToast : null;
  if (!toast) return null;

  const pillBackground = scheme === 'dark' ? colors.surfaceMuted : colors.text;
  const pillText = scheme === 'dark' ? colors.text : colors.surface;

  const overlay = (
    <View
      testID="toast-overlay"
      pointerEvents="box-none"
      style={[styles.overlay, { paddingTop: insets.top + 12 }]}
    >
      <Animated.View
        key={toast.id}
        testID="toast"
        entering={LIST_ENTERING}
        exiting={LIST_EXITING}
        pointerEvents="none"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={[
          styles.pill,
          {
            backgroundColor: pillBackground,
            borderColor: scheme === 'dark' ? colors.border : 'transparent',
            shadowColor: colors.shadow,
          },
        ]}
      >
        <Text testID="toast-message" style={[styles.message, { color: pillText }]}>
          {toast.message}
        </Text>
      </Animated.View>
    </View>
  );

  if (Platform.OS === 'ios') {
    return <FullWindowOverlay>{overlay}</FullWindowOverlay>;
  }
  return overlay;
}

/**
 * Mount inside React Native `Modal`s where `notify()` may run. On Android a `Modal` opens its own
 * Dialog window above the root `ToastHost`, so this takes over while the modal is open; on iOS the
 * root `FullWindowOverlay` already sits above every modal.
 */
export function ModalToastHost() {
  if (Platform.OS !== 'android') return null;
  return <ToastHost />;
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    paddingHorizontal: spacing.screen,
    zIndex: 1000,
    elevation: 24,
  },
  pill: {
    maxWidth: 360,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 10,
  },
  message: {
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 20,
  },
});
