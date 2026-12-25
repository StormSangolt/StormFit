/** The app's keypad for the focused weight or reps field (#48); the set row owns the text. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard } from 'react-native';

import type { NumberKeypadProps } from './NumberKeypad';

export function useKeypad() {
  const [keypad, setKeypad] = useState<{ setId: string; props: NumberKeypadProps } | null>(null);
  const keypadRef = useRef(keypad);
  useEffect(() => {
    keypadRef.current = keypad;
  });
  const onKeypad = useCallback((setId: string, props: NumberKeypadProps | null) => {
    setKeypad((current) => (props ? { setId, props } : current?.setId === setId ? null : current));
  }, []);
  const dismissKeypad = useCallback(() => {
    keypadRef.current?.props.onDismiss?.();
    Keyboard.dismiss();
  }, []);
  const keypadOpen = keypad !== null;
  // Back closes the keypad on Android, as it does the system keyboard. Blurring the field saves it.
  useEffect(() => {
    if (!keypadOpen) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      dismissKeypad();
      return true;
    });
    return () => subscription.remove();
  }, [dismissKeypad, keypadOpen]);
  return { keypad, onKeypad, dismissKeypad };
}
