/** The pressure map behind a screen. Behind the tabs one shared map glides along; other screens have a still one. */
import { createContext, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { isobarPaths, MAP_HEIGHT, MAP_WIDTH } from '@/lib/isobars';
import { useTheme } from '@/lib/theme';

import { MAP_DRIFT, MAP_GLIDE } from './motion';

/** True inside the tabs, where the map is drawn once behind all of them. */
export const SharedWeatherContext = createContext(false);

interface Props {
  /** 0 (still air) to 1 (storm); see `windFor`. */
  wind?: number;
  /** Which tab is open, counted from the middle one: the map glides sideways when it changes. */
  place?: number;
  /** Lets the map drift slowly. Only for the map that is on screen. */
  drifting?: boolean;
  opacity?: number;
}

export function WeatherMap({ wind = 0.2, place = 0, drifting = false, opacity = 0.5 }: Props) {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const paths = isobarPaths(wind);
  const at = useSharedValue(place);
  const drift = useSharedValue(0);

  useEffect(() => {
    at.set(reducedMotion ? place : withSpring(place, MAP_GLIDE));
  }, [at, place, reducedMotion]);
  useEffect(() => {
    if (!drifting || reducedMotion) return;
    drift.set(withRepeat(withTiming(1, MAP_DRIFT), -1, true));
    return () => cancelAnimation(drift);
  }, [drift, drifting, reducedMotion]);

  const moving = useAnimatedStyle(() => {
    'worklet';
    return {
      transform: [
        { translateX: at.get() * -46 + drift.get() * 14 },
        { translateY: drift.get() * -18 },
        { rotate: `${at.get() * 5 + drift.get() * 4}deg` },
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // One picture that is moved around, not redrawn for every frame.
      renderToHardwareTextureAndroid={drifting}
      shouldRasterizeIOS={drifting}
      style={[styles.map, { opacity }, moving]}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} preserveAspectRatio="xMidYMid slice">
        <Path d={paths.thin} stroke={colors.text} strokeOpacity={0.17} strokeWidth={1.4} fill="none" />
        <Path d={paths.heavy} stroke={colors.text} strokeOpacity={0.3} strokeWidth={2.2} fill="none" />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  // Larger than the screen on every side, so no edge shows when it moves and turns.
  map: { position: 'absolute', left: '-36%', right: '-36%', top: '-12%', bottom: '-12%' },
});
