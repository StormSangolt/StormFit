import { fireEvent, render, screen } from '@testing-library/react-native';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';

import { DismissKeyboard } from '@/lib/ui';

describe('DismissKeyboard (#286)', () => {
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

    await fireEvent.press(screen.getByTestId('outside'));

    expect(dismiss).toHaveBeenCalledTimes(1);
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
