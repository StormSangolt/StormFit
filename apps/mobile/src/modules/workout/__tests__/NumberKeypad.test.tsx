import { fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { Platform, StyleSheet } from 'react-native';

import { defaultNS, resources } from '@/i18n/resources';
import { applyKey, NumberKeypad } from '@/modules/workout';

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

describe('applyKey pure keypad logic (#323 / #76)', () => {
  const weightOpts = { step: 2.5, allowDecimal: true };
  const repsOpts = { step: 1, allowDecimal: false };

  test('Given digits, when pressing keys, then digits append without redundant leading zeros', () => {
    expect(applyKey('', '5', weightOpts)).toBe('5');
    expect(applyKey('5', '0', weightOpts)).toBe('50');
    expect(applyKey('', '0', weightOpts)).toBe('0');
    expect(applyKey('0', '0', weightOpts)).toBe('0');
    expect(applyKey('0', '5', weightOpts)).toBe('5');
    expect(applyKey('0,', '5', weightOpts)).toBe('0,5');
  });

  test('Given decimal key presses, when allowDecimal is true or false, then at most one decimal separator is allowed', () => {
    expect(applyKey('', ',', weightOpts)).toBe('0,');
    expect(applyKey('', '.', weightOpts)).toBe('0.');
    expect(applyKey('12', ',', weightOpts)).toBe('12,');
    expect(applyKey('12,5', ',', weightOpts)).toBe('12,5');
    expect(applyKey('12,5', '.', weightOpts)).toBe('12,5');
    expect(applyKey('12', ',', repsOpts)).toBe('12');
    expect(applyKey('', ',', repsOpts)).toBe('');
  });

  test('Given backspace, when applied, then the last character is removed down to empty string', () => {
    expect(applyKey('12,5', 'backspace', weightOpts)).toBe('12,');
    expect(applyKey('5', 'backspace', weightOpts)).toBe('');
    expect(applyKey('', 'backspace', weightOpts)).toBe('');
  });

  test('Given +step and -step, when applied, then value increments or decrements cleanly and never goes below 0', () => {
    expect(applyKey('2,5', '+', weightOpts)).toBe('5');
    expect(applyKey('', '+', weightOpts)).toBe('2,5');
    expect(applyKey('5', '-', weightOpts)).toBe('2,5');
    expect(applyKey('1', '-', weightOpts)).toBe('0');
    expect(applyKey('0', '-', weightOpts)).toBe('0');
    expect(applyKey('2.5', '+', { step: 2.5, allowDecimal: true, decimalSeparator: '.' })).toBe('5');
    expect(applyKey('0', '+', { step: 2.5, allowDecimal: true, decimalSeparator: '.' })).toBe('2.5');
    expect(applyKey('8', '+', repsOpts)).toBe('9');
    expect(applyKey('0', '-', repsOpts)).toBe('0');
  });
});

describe('NumberKeypad component (#323 / #76)', () => {
  test.each([
    ['ios', 1],
    ['android', 0],
  ] as const)('Given %s, when the keypad is open, then it has %i close buttons: Android has the back button (#301)', async (os, count) => {
    const platform = jest.replaceProperty(Platform, 'OS', os);
    try {
      const onDismiss = jest.fn();
      await render(
        <I18nextProvider i18n={i18n}>
          <NumberKeypad value="80" step={2.5} allowDecimal onChange={jest.fn()} onNext={jest.fn()} onDismiss={onDismiss} />
        </I18nextProvider>,
      );
      const buttons = screen.queryAllByRole('button', { name: 'Lukk tastatur' });
      expect(buttons).toHaveLength(count);
      if (buttons[0]) await fireEvent.press(buttons[0]);
      expect(onDismiss).toHaveBeenCalledTimes(count);
    } finally {
      platform.restore();
    }
  });

  test('Given NumberKeypad, when pressing digits, decimal, backspace, +/-step and Neste, then onChange and onNext are called and keys are >= 48 dp', async () => {
    const onChange = jest.fn();
    const onNext = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <NumberKeypad value="2,5" step={2.5} allowDecimal onChange={onChange} onNext={onNext} />
      </I18nextProvider>,
    );

    const digitStyle = StyleSheet.flatten(screen.getByTestId('keypad-digit-5').props.style);
    expect(digitStyle.minHeight).toBeGreaterThanOrEqual(48);

    await fireEvent.press(screen.getByTestId('keypad-plus'));
    expect(onChange).toHaveBeenLastCalledWith('5');

    await fireEvent.press(screen.getByTestId('keypad-minus'));
    expect(onChange).toHaveBeenLastCalledWith('0');

    await fireEvent.press(screen.getByTestId('keypad-backspace'));
    expect(onChange).toHaveBeenLastCalledWith('2,');

    await fireEvent.press(screen.getByTestId('keypad-next'));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  test('Given allowDecimal is false, when rendering NumberKeypad, then the decimal key stays in the layout but is disabled', async () => {
    const onChange = jest.fn();
    await render(
      <I18nextProvider i18n={i18n}>
        <NumberKeypad value="8" step={1} allowDecimal={false} onChange={onChange} onNext={jest.fn()} />
      </I18nextProvider>,
    );

    const decimal = screen.getByTestId('keypad-decimal');
    expect(decimal.props.accessibilityState).toEqual({ disabled: true });
    await fireEvent.press(decimal);
    expect(onChange).not.toHaveBeenCalled();
  });
});
