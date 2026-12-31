import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { radius, useTheme } from '@/lib/theme';

import { FAST_MS, GLIDE, PRESSED } from './motion';
import { Text } from './Text';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface Props<T extends string> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}

const PADDING = 3;

/** How much a label grows, `away` steps from the finger: most under it, a little next to it, as in a dock. */
export function swell(away: number): number {
  'worklet';
  const x = Math.abs(away) / 1.8;
  return x >= 1 ? 0 : (1 + Math.cos(x * Math.PI)) / 2;
}

/** Shared segmented control used across Settings, Calendar and Statistics screens. Tap a choice, or slide between them. */
export function SegmentedControl<T extends string>({ options, value, onChange, testID }: Props<T>) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const index = Math.max(0, options.findIndex((option) => option.value === value));
  const last = options.length - 1;
  const step = Math.max(0, width - 2 * PADDING) / options.length;
  /** Where the marker is, in steps. */
  const at = useSharedValue(index);
  const held = useSharedValue(0);
  /** The choice last reported while sliding. */
  const reported = useSharedValue(index);

  useEffect(() => {
    reported.set(index);
    // While a finger holds the marker, the finger decides where it is.
    if (held.get() === 0) at.set(reducedMotion ? index : withSpring(index, GLIDE));
  }, [at, held, index, reducedMotion, reported]);

  const report = (next: number) => {
    void Haptics.selectionAsync();
    onChange(options[next]!.value);
  };

  const slide = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-14, 14],
    onActivate: () => {
      'worklet';
      held.set(withTiming(1, { duration: FAST_MS }));
    },
    onUpdate: (e) => {
      'worklet';
      if (step <= 0) return;
      const place = Math.min(last, Math.max(0, (e.x - PADDING) / step - 0.5));
      at.set(place);
      const nearest = Math.round(place);
      if (nearest === reported.get()) return;
      reported.set(nearest);
      scheduleOnRN(report, nearest);
    },
    onDeactivate: () => {
      'worklet';
      held.set(withTiming(0, { duration: FAST_MS }));
      at.set(withSpring(reported.get(), GLIDE));
    },
  });

  const marker = useAnimatedStyle(() => {
    'worklet';
    return { transform: [{ translateX: at.get() * step }, { scaleY: 1 + 0.12 * held.get() }] };
  });

  return (
    <GestureDetector gesture={slide}>
      <View
        style={[styles.track, { backgroundColor: colors.neutral }]}
        testID={testID}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        {width > 0 ? <Animated.View style={[styles.marker, { width: step, backgroundColor: colors.primary }, marker]} /> : null}
        {options.map((option, i) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => onChange(option.value)}
              style={({ pressed }) => [styles.item, pressed && styles.pressed]}
            >
              <Swelling index={i} at={at} held={held}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[styles.label, { color: selected ? colors.onPrimary : colors.textMuted }]}
                >
                  {option.label}
                </Text>
              </Swelling>
            </Pressable>
          );
        })}
      </View>
    </GestureDetector>
  );
}

function Swelling({ index, at, held, children }: { index: number; at: SharedValue<number>; held: SharedValue<number>; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => {
    'worklet';
    return { transform: [{ scale: 1 + 0.16 * held.get() * swell(at.get() - index) }] };
  });
  return <Animated.View style={style}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', padding: PADDING, borderRadius: radius.md },
  marker: { position: 'absolute', left: PADDING, top: PADDING, bottom: PADDING, borderRadius: radius.md - PADDING },
  item: { flex: 1, minHeight: 38, paddingHorizontal: 6, paddingVertical: 6, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13, fontWeight: '700' },
  pressed: PRESSED,
});
