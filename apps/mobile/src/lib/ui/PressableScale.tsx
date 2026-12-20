import { useState } from 'react';
import { Pressable, type PressableProps, type PressableStateCallbackType, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Short spring so the card reacts at once and settles quickly when let go. */
const SPRING = { damping: 18, stiffness: 320, mass: 0.5 } as const;
const PRESSED_SCALE = 0.97;

/**
 * Pressable with a subtle press feedback (#171): its content scales to 0.97
 * while held and springs back on release. All Pressable props, including
 * accessibility props, are forwarded unchanged.
 */
export function PressableScale({ style, onPressIn, onPressOut, ...props }: PressableProps) {
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const animatedStyle = useAnimatedStyle(() => {
    'worklet';
    return { transform: [{ scale: scale.get() }] };
  });
  // Cast: expo-env.d.ts (generated locally by Expo) adds a required `hovered` that plain RN types do not have.
  const resolvedStyle = typeof style === 'function' ? style({ pressed } as PressableStateCallbackType) : style;

  return (
    <AnimatedPressable
      {...props}
      style={StyleSheet.compose(resolvedStyle, animatedStyle)}
      onPressIn={(event) => {
        setPressed(true);
        scale.set(withSpring(PRESSED_SCALE, SPRING));
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        scale.set(withSpring(1, SPRING));
        onPressOut?.(event);
      }}
    />
  );
}
