// Native animation, gesture and haptics modules do not load in Jest. The tests
// exercise logic, not animation, so light stand-ins are enough.
jest.mock('react-native-reanimated', () => {
  const React = jest.requireActual('react');
  const { FlatList, View } = jest.requireActual('react-native');
  const makeLayoutAnim = (name: string) => {
    const anim = {
      name,
      durationMs: undefined as number | undefined,
      duration(ms: number) {
        return { ...anim, durationMs: ms };
      },
    };
    return anim;
  };
  const useSharedValue = <T,>(initial: T) => {
    const ref = React.useRef(null) as { current: { get: () => T; set: (next: T) => void; value: T } | null };
    if (!ref.current) {
      let v = initial;
      ref.current = {
        get: () => v,
        set: (next: T) => {
          v = next;
          if (ref.current) ref.current.value = next;
        },
        value: initial,
      };
    }
    return ref.current;
  };
  return {
    __esModule: true,
    default: {
      View,
      FlatList,
      createAnimatedComponent: <T,>(component: T) => component,
    },
    LinearTransition: makeLayoutAnim('LinearTransition'),
    FadeIn: makeLayoutAnim('FadeIn'),
    FadeOut: makeLayoutAnim('FadeOut'),
    useSharedValue,
    useAnimatedStyle: (fn: () => object) => fn(),
    useReducedMotion: jest.fn(() => false),
    cancelAnimation: jest.fn(),
    Easing: {
      linear: (t: number) => t,
      ease: (t: number) => t,
      out: (fn: (t: number) => number) => fn,
      in: (fn: (t: number) => number) => fn,
      inOut: (fn: (t: number) => number) => fn,
      cubic: (t: number) => t,
      quad: (t: number) => t,
    },
    withSpring: jest.fn(<T,>(v: T, _config?: unknown) => v),
    // Done at once, so what waits for the end of an animation happens in the same tap.
    withTiming: jest.fn(<T,>(v: T, _config?: unknown, done?: (finished: boolean) => void) => {
      done?.(true);
      return v;
    }),
    withRepeat: jest.fn(<T,>(v: T) => v),
    withDelay: jest.fn(<T,>(_delayMs: number, v: T) => v),
    withSequence: jest.fn(<T,>(...values: T[]) => values[values.length - 1] as T),
  };
});
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: unknown }) => children,
  GestureHandlerRootView: jest.requireActual('react-native').View,
  usePanGesture: jest.fn(() => ({})),
}));
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: <T extends unknown[]>(fn: (...args: T) => void, ...args: T) => fn(...args),
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(() => Promise.resolve()),
  selectionAsync: jest.fn(),
  ImpactFeedbackStyle: { Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
jest.mock('expo-blur', () => ({ BlurView: jest.requireActual('react-native').View }));

// The system calendar is native: the stand-in is a View that keeps the picker's props, so a test can «pick» a date by
// calling `onValueChange`. On Android the dialog is `DateTimePickerAndroid.open`, a jest.fn a test can read.
jest.mock('@react-native-community/datetimepicker', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Picker = (props: object) => React.createElement(View, props);
  return { __esModule: true, default: Picker, DateTimePickerAndroid: { open: jest.fn() } };
});

// The swipe needs Reanimated's UI runtime. The stand-in shows the row; tests open it through the prop.
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: ({ children, testID, enabled, onSwipeableOpen, dragOffsetFromRight }: Record<string, unknown>) => {
      // The real component throws on this.
      if (Number(dragOffsetFromRight ?? 0) > 0) throw new Error("dragOffsetFromRight should be non-positive");
      return React.createElement(View, { testID, enabled, onSwipeableOpen }, children);
    },
  };
});

// On iOS a modal waits for the previous one's closing animation. Tests have no animation, so modals open at once;
// the waiting itself is tested in AppModal.test.tsx.
jest.mock('@/lib/ui/AppModal', () => {
  const { Modal } = jest.requireActual('react-native');
  return { __esModule: true, ...jest.requireActual('@/lib/ui/AppModal'), AppModal: Modal };
});
