/** Safe-area helpers that work inside React Native Modals on iOS and in tests without a root provider. */
import { createContext, type ReactNode, useContext } from 'react';
import { Dimensions, Platform, type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import {
  type EdgeInsets,
  initialWindowMetrics,
  type Metrics,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  SafeAreaView,
} from 'react-native-safe-area-context';

import { useTheme } from '@/lib/theme';

import { SharedWeatherContext, WeatherMap } from './WeatherMap';

const ZERO_INSETS: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** True inside `ModalSafeArea`, where the root provider's insets are not those of the window. */
const InModalContext = createContext(false);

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
 * `SafeAreaView`s measure the modal window's real notch and home-indicator insets on iOS. Android's already do; there it only tells
 * `ScreenSafeArea` that it is in a modal.
 */
export function ModalSafeArea({ children }: { children: ReactNode }) {
  const parentInsets = useContext(SafeAreaInsetsContext);
  if (Platform.OS !== 'ios') return <InModalContext.Provider value>{children}</InModalContext.Provider>;
  const { width, height } = Dimensions.get('window');
  const fallbackMetrics: Metrics = {
    frame: { x: 0, y: 0, width, height },
    insets: parentInsets ?? ZERO_INSETS,
  };
  return <SafeAreaProvider initialMetrics={initialWindowMetrics ?? fallbackMetrics}>{children}</SafeAreaProvider>;
}

/**
 * The outermost view of a screen, clear of the status bar and the navigation bar. On Android `SafeAreaView` gets its
 * insets only after the first layout, so the content is drawn under the status bar and then jumps down; the insets
 * from the root provider are there from the start. iOS keeps `SafeAreaView`, which also measures modal cards right.
 * So does a screen shown in a `Modal` (inside `ModalSafeArea`): that window has insets of its own.
 */
export function ScreenSafeArea({
  edges,
  style,
  wind,
  drifting,
  children,
}: {
  edges: readonly ('top' | 'bottom')[];
  style?: StyleProp<ViewStyle>;
  /** How tight the map behind the screen is, 0 to 1; not used in the tabs, which share one map. */
  wind?: number;
  /** Lets that map drift slowly, for a calm screen without a list. */
  drifting?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeInsets();
  const inModal = useContext(InModalContext);
  const shared = useContext(SharedWeatherContext);
  const { colors } = useTheme();
  // The tabs share one map behind them, so there the screen itself is see-through.
  const look = shared ? [style, styles.seeThrough] : [style, styles.clipped];
  // A list fills its screen with rows in the surface color; the map would only show in the gaps between them.
  const isList = StyleSheet.flatten(style)?.backgroundColor === colors.surface;
  const map = shared || isList ? null : <WeatherMap wind={wind} drifting={drifting} />;
  if (Platform.OS !== 'android' || inModal) {
    return (
      <SafeAreaView style={look} edges={edges}>
        {map}
        {children}
      </SafeAreaView>
    );
  }
  // Like SafeAreaView, the insets come on top of the padding the screen has itself.
  const own: ViewStyle = StyleSheet.flatten(look) ?? {};
  const room = (side: 'top' | 'bottom', padding: ViewStyle['padding']) =>
    (typeof padding === 'number' ? padding : 0) + (edges.includes(side) ? insets[side] : 0);
  return (
    <View
      style={[
        own,
        {
          paddingTop: room('top', own.paddingTop ?? own.paddingVertical ?? own.padding),
          paddingBottom: room('bottom', own.paddingBottom ?? own.paddingVertical ?? own.padding),
        },
      ]}
    >
      {map}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  seeThrough: { backgroundColor: 'transparent' },
  clipped: { overflow: 'hidden' },
});
