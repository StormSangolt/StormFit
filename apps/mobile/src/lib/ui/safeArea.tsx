/** Safe-area helpers that work inside React Native Modals on iOS and in tests without a root provider. */
import { type ReactNode, useContext } from 'react';
import { Dimensions, Platform } from 'react-native';
import {
  type EdgeInsets,
  initialWindowMetrics,
  type Metrics,
  SafeAreaInsetsContext,
  SafeAreaProvider,
} from 'react-native-safe-area-context';

const ZERO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Reads the safe-area insets, falling back to zeros when rendered outside a SafeAreaProvider (e.g. unit tests). */
export function useSafeInsets(): EdgeInsets {
  return useContext(SafeAreaInsetsContext) ?? ZERO_INSETS;
}

/** Insets for a sheet in a `Modal`: the notch and home indicator on iOS. Zeros on Android, where the sheets have room already. */
export function useSheetInsets(): EdgeInsets {
  const insets = useSafeInsets();
  return Platform.OS === 'ios' ? insets : ZERO_INSETS;
}

/**
 * Wraps the content of a full-screen React Native `Modal` in its own `SafeAreaProvider` so nested
 * `SafeAreaView`s measure the modal window's real notch and home-indicator insets on iOS. Android's already do, so there it adds nothing.
 */
export function ModalSafeArea({ children }: { children: ReactNode }) {
  const parentInsets = useContext(SafeAreaInsetsContext);
  if (Platform.OS !== 'ios') return children;
  const { width, height } = Dimensions.get('window');
  const fallbackMetrics: Metrics = {
    frame: { x: 0, y: 0, width, height },
    insets: parentInsets ?? ZERO_INSETS,
  };
  return <SafeAreaProvider initialMetrics={initialWindowMetrics ?? fallbackMetrics}>{children}</SafeAreaProvider>;
}
