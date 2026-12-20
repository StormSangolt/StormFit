import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { PressableScale } from '@/lib/ui';

function renderedScale(): number | undefined {
  const style = StyleSheet.flatten(screen.getByTestId('pressable').props.style);
  const transform = style?.transform;
  return Array.isArray(transform) && typeof transform[0] === 'object' ? transform[0].scale : undefined;
}

describe('PressableScale (#171)', () => {
  test('Given PressableScale, when I press and hold then release and tap, then it scales to 0.97 and back and onPress runs like Pressable', async () => {
    const onPress = jest.fn();
    const onPressIn = jest.fn();
    const onPressOut = jest.fn();
    await render(
      <PressableScale
        testID="pressable"
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        accessibilityRole="button"
        accessibilityLabel="Lagre"
        style={{ padding: 4 }}
      >
        <Text>Lagre</Text>
      </PressableScale>,
    );

    expect(screen.getByRole('button', { name: 'Lagre' })).toBeTruthy();
    expect(renderedScale()).toBe(1);

    await fireEvent(screen.getByTestId('pressable'), 'pressIn');
    expect(onPressIn).toHaveBeenCalledTimes(1);
    expect(renderedScale()).toBe(0.97);
    expect(onPress).not.toHaveBeenCalled();

    await fireEvent(screen.getByTestId('pressable'), 'pressOut');
    expect(onPressOut).toHaveBeenCalledTimes(1);
    expect(renderedScale()).toBe(1);

    await fireEvent.press(screen.getByTestId('pressable'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test('Given a Pressable-style style function, when pressed, then it gets the pressed state and accessibility props are kept', async () => {
    const style = jest.fn(() => ({ padding: 4 }));
    await render(
      <PressableScale
        testID="pressable"
        accessibilityRole="button"
        accessibilityLabel="Velg"
        style={style}
      >
        <Text>Velg</Text>
      </PressableScale>,
    );

    expect(screen.getByLabelText('Velg')).toBeTruthy();
    await fireEvent(screen.getByTestId('pressable'), 'pressIn');
    expect(style).toHaveBeenLastCalledWith({ pressed: true });
    await fireEvent(screen.getByTestId('pressable'), 'pressOut');
    expect(style).toHaveBeenLastCalledWith({ pressed: false });
  });
});
