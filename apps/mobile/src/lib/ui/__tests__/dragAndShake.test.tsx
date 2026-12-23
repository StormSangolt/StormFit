import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { StyleSheet, Text } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import { withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, PreferencesProvider } from '@/lib/preferences';
import { DragSheet, FAST_MS, FLING_VELOCITY, releases, rubberBand, ShakeView, SPRING } from '@/lib/ui';
import { ResumeBubble } from '@/modules/workout';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

const store = () => createPreferencesStore({ getItemSync: () => null, setItemSync: () => undefined });
const wrap = (ui: React.ReactElement) => (
  <I18nextProvider i18n={i18n}>
    <PreferencesProvider store={store()}>{ui}</PreferencesProvider>
  </I18nextProvider>
);

/** Lets go of the drag most recently set up by the component. */
const letGo = (translationY: number, velocityY = 0, canceled = false) => {
  const config = jest.mocked(usePanGesture).mock.lastCall?.[0] as unknown as {
    onDeactivate: (e: { translationY: number; velocityY: number; canceled: boolean }) => void;
  };
  config.onDeactivate({ translationY, velocityY, canceled });
};

describe('animations (#39)', () => {
  beforeEach(() => jest.clearAllMocks());

  test('Given a pull past the edge, when I keep pulling, then it gives less and less and never past the limit', () => {
    expect(rubberBand(0, 48)).toBe(0);
    expect(rubberBand(50, 48)).toBeLessThan(50);
    expect(rubberBand(200, 48) - rubberBand(150, 48)).toBeLessThan(rubberBand(100, 48) - rubberBand(50, 48));
    expect(rubberBand(10_000, 48)).toBeLessThan(48);
    expect(rubberBand(-50, 48)).toBe(-rubberBand(50, 48));
  });

  test('Given a drag, when I let go, then a long drag or a flick acts and a flick back does not', () => {
    expect(releases(100, 0, 80)).toBe(true);
    expect(releases(20, FLING_VELOCITY, 80)).toBe(true);
    expect(releases(20, 0, 80)).toBe(false);
    expect(releases(100, -FLING_VELOCITY - 1, 80)).toBe(false);
    expect(releases(-100, FLING_VELOCITY, 80)).toBe(false);
  });

  test('Given a sheet, when I drag it down and let go, then it closes and the spring keeps the speed of my thumb', async () => {
    const onDismiss = jest.fn();
    await render(
      wrap(
        <DragSheet onDismiss={onDismiss}>
          <Text>innhold</Text>
        </DragSheet>,
      ),
    );

    letGo(30);
    letGo(200, 0, true);
    expect(onDismiss).not.toHaveBeenCalled();

    letGo(120, 500);
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(withSpring).toHaveBeenLastCalledWith(0, { ...SPRING, velocity: 500 });
  });

  test('Given the active workout bubble, when I drag it up, then the workout opens, and dragging down does nothing', async () => {
    const onPress = jest.fn();
    await render(wrap(<ResumeBubble startedAt={new Date(2026, 0, 1)} onPress={onPress} onDiscard={jest.fn()} />));

    letGo(120, 900);
    expect(onPress).not.toHaveBeenCalled();
    letGo(-40);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('Given the bubble, when I press and hold it, then it scales to 0.97, and a tap still opens the workout', async () => {
    const onPress = jest.fn();
    await render(wrap(<ResumeBubble startedAt={new Date(2026, 0, 1)} onPress={onPress} onDiscard={jest.fn()} />));
    const resume = screen.getByRole('button', { name: i18n.t('resume', { ns: 'workout' }) });

    await fireEvent(resume, 'pressIn');
    expect(withTiming).toHaveBeenLastCalledWith(0.97, { duration: FAST_MS });
    await fireEvent.press(resume);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('Given an error message, when a save fails, then the message shows, shakes, and shakes again on the next failure', async () => {
    const error = (shakeKey: number) => (
      <ShakeView shakeKey={shakeKey} style={styles.box}>
        <Text>Feil</Text>
      </ShakeView>
    );
    const view = await render(error(1));
    expect(screen.getByText('Feil')).toBeTruthy();
    expect(withSequence).toHaveBeenCalledTimes(1);

    await view.rerender(error(1));
    expect(withSequence).toHaveBeenCalledTimes(1);
    await view.rerender(error(2));
    expect(withSequence).toHaveBeenCalledTimes(2);
  });
});

const styles = StyleSheet.create({ box: { padding: 1 } });
