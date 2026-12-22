import { fireEvent, render, screen } from '@testing-library/react-native';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';

import { DismissKeyboard } from '@/lib/ui';

describe('DismissKeyboard (#286)', () => {
  beforeEach(() => jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true));
  afterEach(() => jest.restoreAllMocks());

  it('Given a text field, when I tap outside it, then the keyboard is dismissed', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    await render(
      <DismissKeyboard>
        <View>
          <TextInput placeholder="Navn" />
          <Text testID="outside">Tom flate</Text>
        </View>
      </DismissKeyboard>,
    );

    await fireEvent(screen.getByTestId('outside'), 'responderRelease');

    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['closed', false],
    ['open', true],
  ])('Given the keyboard is %s, when a touch starts outside a field, then the wrapper takes it: %s (#163)', async (_state, visible) => {
    jest.spyOn(Keyboard, 'isVisible').mockReturnValue(visible);
    await render(
      <DismissKeyboard>
        <Text>Tom flate</Text>
      </DismissKeyboard>,
    );

    // Holding the touch would stop a list inside from scrolling on Android.
    expect(screen.root!.props.onStartShouldSetResponder()).toBe(visible);
  });

  it('Given a button inside, when I tap it, then the button runs once and the wrapper does not also handle the tap', async () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined);
    const onPress = jest.fn();
    await render(
      <DismissKeyboard>
        <View>
          <Pressable onPress={onPress} accessibilityRole="button">
            <Text>Lagre</Text>
          </Pressable>
        </View>
      </DismissKeyboard>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Lagre' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(dismiss).not.toHaveBeenCalled();
  });
});
