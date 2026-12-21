import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { ClearableTextInput } from '../ClearableTextInput';

function Field({ initial, whileEditing = false }: { initial: string; whileEditing?: boolean }) {
  const [value, setValue] = useState(initial);
  return (
    <ClearableTextInput testID="field" value={value} onChangeText={setValue} clearWhileEditingOnly={whileEditing} />
  );
}
const clearButton = () => screen.queryByRole('button', { name: /Tøm feltet|Clear text|clearText/ });

describe('#141 clear button in text fields', () => {
  it('Given text in the field, when the clear button is pressed, then the field is empty and the button is gone', async () => {
    await render(<Field initial="pull up" />);
    await fireEvent.press(clearButton()!);
    expect(screen.getByTestId('field').props.value).toBe('');
    expect(clearButton()).toBeNull();
  });

  it('Given an empty field, when text is typed, then the clear button appears', async () => {
    await render(<Field initial="" />);
    expect(clearButton()).toBeNull();
    await fireEvent.changeText(screen.getByTestId('field'), 'bench');
    expect(clearButton()).not.toBeNull();
  });

  it('Given a stored note, when it is not being edited, then the clear button is hidden until the field has focus', async () => {
    await render(<Field initial="seat 4" whileEditing />);
    expect(clearButton()).toBeNull();
    await fireEvent(screen.getByTestId('field'), 'focus');
    expect(clearButton()).not.toBeNull();
    await fireEvent(screen.getByTestId('field'), 'blur');
    expect(clearButton()).toBeNull();
  });
});
