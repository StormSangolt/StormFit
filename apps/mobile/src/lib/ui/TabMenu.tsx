/** The menu at the bottom: a filled marker glides to the open tab. */
import type { BottomTabBarProps } from 'expo-router/tabs';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';

import { typography, useTheme } from '@/lib/theme';

import { GLIDE, PRESSED } from './motion';
import { Text } from './Text';

const MARKER = { width: 60, height: 32 } as const;

export function TabMenu({ state, descriptors, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const [width, setWidth] = useState(0);
  const at = useSharedValue(state.index);
  const step = width / state.routes.length;

  useEffect(() => {
    at.set(reducedMotion ? state.index : withSpring(state.index, GLIDE));
  }, [at, state.index, reducedMotion]);

  const marker = useAnimatedStyle(() => {
    'worklet';
    return { transform: [{ translateX: (at.get() + 0.5) * step - MARKER.width / 2 }] };
  });

  return (
    <View style={[styles.menu, { backgroundColor: colors.background, paddingBottom: insets.bottom }]}>
      <View style={styles.row} accessibilityRole="tablist" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 ? <Animated.View style={[styles.marker, { backgroundColor: colors.primary }, marker]} /> : null}
        {state.routes.map((route, i) => {
          const { options } = descriptors[route.key]!;
          const open = i === state.index;
          const label = options.title ?? route.name;
          return (
            <Pressable
              key={route.key}
              testID={options.tabBarButtonTestID}
              accessibilityRole="tab"
              accessibilityState={{ selected: open }}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!open && !event.defaultPrevented) navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              style={({ pressed }) => [styles.tab, pressed && PRESSED]}
            >
              <View style={styles.icon}>
                {options.tabBarIcon?.({ focused: open, color: open ? colors.onPrimary : colors.text, size: 22 })}
              </View>
              <Text numberOfLines={1} style={[typography.caption, styles.label, { color: open ? colors.text : colors.textMuted }]}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { paddingHorizontal: 12 },
  row: { flexDirection: 'row' },
  tab: { flex: 1, alignItems: 'center', paddingTop: 8, paddingBottom: 8, gap: 4 },
  icon: { height: MARKER.height, justifyContent: 'center' },
  marker: { position: 'absolute', top: 8, left: 0, ...MARKER, borderRadius: MARKER.height / 2 },
  label: { fontSize: 12, fontWeight: '700' },
});
