import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { DeviceEventEmitter, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import { withTiming } from 'react-native-reanimated';

import { FAST_MS, MODAL_CLOSE_MS, NORMAL_MS, Sheet, type SheetDismissal } from '@/lib/ui';

type Done = (finished: boolean) => void;

/** Holds the closing animation until the test ends it. */
const holdAnimations = () => {
  const ends: Done[] = [];
  jest.mocked(withTiming).mockImplementation(((value: number, _config: unknown, done?: Done) => {
    if (done) ends.push(done);
    return value;
  }) as unknown as typeof withTiming);
  return { end: (finished = true) => act(async () => ends.splice(0).forEach((done) => done(finished))), ends };
};

const sheet = (props: { onClose: () => void; onDismiss?: (how: SheetDismissal, close: () => void) => void; onChoose?: () => void }) => (
  <Sheet onClose={props.onClose} onDismiss={props.onDismiss} modalTestID="modal" backdropTestID="backdrop" testID="panel">
    {(close) => (
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          props.onChoose?.();
          close();
        }}
      >
        <Text>Velg</Text>
      </Pressable>
    )}
  </Sheet>
);
const hidden = { includeHiddenElements: true };
/** The phone reports that the modal is on screen. */
const phoneShows = () => fireEvent(screen.getByTestId('modal', hidden), 'show');
const dragDown = () => {
  const config = jest.mocked(usePanGesture).mock.lastCall?.[0] as unknown as {
    onDeactivate: (e: { translationY: number; velocityY: number; canceled: boolean }) => void;
  };
  config.onDeactivate({ translationY: 200, velocityY: 0, canceled: false });
};

describe('Sheet (#214)', () => {
  const original = jest.mocked(withTiming).getMockImplementation();
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => {
    jest.mocked(withTiming).mockImplementation(original);
  });

  test('Given a sheet, when it opens and closes, then it slides with the shared times and leaves after the slide', async () => {
    const { end } = holdAnimations();
    const onClose = jest.fn();
    await render(sheet({ onClose }));
    expect(withTiming).not.toHaveBeenCalled();
    await phoneShows();
    expect(withTiming).toHaveBeenLastCalledWith(0, { duration: NORMAL_MS });

    await fireEvent.press(screen.getByTestId('backdrop', hidden));
    expect(withTiming).toHaveBeenLastCalledWith(1, { duration: FAST_MS }, expect.any(Function));
    expect(onClose).not.toHaveBeenCalled();

    await end();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('Given a choice in a sheet, when I tap it, then it counts at once and not after the slide', async () => {
    holdAnimations();
    const onChoose = jest.fn();
    const onClose = jest.fn();
    await render(sheet({ onClose, onChoose }));

    await fireEvent.press(screen.getByText('Velg'));

    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  test('Given a sheet that is closing, when I tap outside again, then it closes once', async () => {
    const { end, ends } = holdAnimations();
    const onClose = jest.fn();
    await render(sheet({ onClose }));

    await fireEvent.press(screen.getByTestId('backdrop', hidden));
    await fireEvent.press(screen.getByTestId('backdrop', hidden));

    expect(ends).toHaveLength(1);
    await end();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('Given a closing sheet that is taken away, when its slide is cut short, then it does not report a close', async () => {
    const { end } = holdAnimations();
    const onClose = jest.fn();
    await render(sheet({ onClose }));

    await fireEvent.press(screen.getByTestId('backdrop', hidden));
    await end(false);

    expect(onClose).not.toHaveBeenCalled();
  });

  test('Given a choice that opens something else, when I tap it, then that opens when the sheet is gone, instead of onClose', async () => {
    const { end } = holdAnimations();
    const onClose = jest.fn();
    const openNext = jest.fn();
    await render(
      <Sheet onClose={onClose}>
        {(close) => (
          <Pressable onPress={() => close(openNext)}>
            <Text>Slett</Text>
          </Pressable>
        )}
      </Sheet>,
    );

    await fireEvent.press(screen.getByText('Slett'));
    expect(openNext).not.toHaveBeenCalled();
    await end();

    expect(openNext).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  test('Given a sheet with its own rule, when I tap outside, press back or drag down, then it is told how and stays open', async () => {
    const onClose = jest.fn();
    const how: SheetDismissal[] = [];
    await render(sheet({ onClose, onDismiss: (by) => how.push(by) }));

    await fireEvent.press(screen.getByTestId('backdrop', hidden));
    await fireEvent(screen.getByTestId('modal', hidden), 'requestClose');
    await act(async () => dragDown());

    expect(how).toEqual(['backdrop', 'back', 'drag']);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Sheet with the system keyboard (#346)', () => {
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
  });

  test.each([
    ['android', 'keyboardDidShow', 0],
    ['ios', 'keyboardWillShow', 300],
  ] as const)('Given %s, when the keyboard opens, then the sheet makes room only if the phone does not', async (platform, event, room) => {
    Platform.OS = platform;
    await render(
      <Sheet onClose={jest.fn()} avoidKeyboard testID="panel">
        {() => <Text>Tittel</Text>}
      </Sheet>,
    );
    const area = screen.getByTestId('panel').parent!.parent!;
    await fireEvent(area, 'layout', {
      persist: () => undefined,
      nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 800 } },
    });

    await act(async () => {
      DeviceEventEmitter.emit(event, { duration: 0, endCoordinates: { screenX: 0, screenY: 500, width: 400, height: 300 } });
    });

    const style = StyleSheet.flatten(screen.getByTestId('panel').parent!.parent!.props.style);
    expect(style.paddingBottom ?? 0).toBe(room);
    expect(style.height).toBeUndefined();
  });
});

describe('Sheet on iOS (#214)', () => {
  const real = jest.requireActual<typeof import('@/lib/ui/AppModal')>('@/lib/ui/AppModal');
  const os = Platform.OS;
  afterEach(() => {
    Platform.OS = os;
    jest.useRealTimers();
    real.resetModalGate();
  });

  test('Given a sheet that just closed, when the next one opens, then it slides in when it shows and not before', async () => {
    Platform.OS = 'ios';
    jest.useFakeTimers();
    const gate = jest.requireMock<{ AppModal: unknown }>('@/lib/ui/AppModal');
    const standIn = gate.AppModal;
    gate.AppModal = real.AppModal;
    try {
      const first = await render(sheet({ onClose: jest.fn() }));
      await first.unmount();
      jest.mocked(withTiming).mockClear();

      await render(sheet({ onClose: jest.fn() }));
      expect(withTiming).not.toHaveBeenCalled();

      await act(async () => jest.advanceTimersByTime(MODAL_CLOSE_MS));
      expect(withTiming).not.toHaveBeenCalled();
      await phoneShows();
      expect(withTiming).toHaveBeenLastCalledWith(0, { duration: NORMAL_MS });
    } finally {
      gate.AppModal = standIn;
    }
  });
});
