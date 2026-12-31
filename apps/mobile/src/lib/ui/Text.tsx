/** React Native's `Text` and `TextInput` in the app's font. Styles keep using `fontWeight`; the right font file follows. */
import { type ComponentProps, createContext, useContext } from 'react';
import { StyleSheet, Text as NativeText, TextInput as NativeTextInput, type TextStyle } from 'react-native';

import { fontFor, fonts } from '@/lib/fonts';

const InsideText = createContext(false);

function withFont(style: ComponentProps<typeof NativeText>['style'], nested: boolean): TextStyle | undefined {
  const flat: TextStyle = StyleSheet.flatten(style) ?? {};
  // Text inside text keeps its parent's font until it asks for another weight.
  if (flat.fontFamily || (nested && flat.fontWeight === undefined)) return flat;
  const fontFamily = fontFor(flat.fontWeight, flat.fontSize);
  const wide = fontFamily === fonts.wide && flat.letterSpacing === undefined ? { letterSpacing: (flat.fontSize ?? 0) * -0.025 } : null;
  // The file already has the weight; asking for it again makes Android thicken the letters.
  return { ...flat, ...wide, fontFamily, fontWeight: 'normal' };
}

export function Text({ style, ...props }: ComponentProps<typeof NativeText>) {
  const nested = useContext(InsideText);
  const text = <NativeText {...props} style={withFont(style, nested)} />;
  return nested ? text : <InsideText.Provider value>{text}</InsideText.Provider>;
}

export function TextInput({ style, ...props }: ComponentProps<typeof NativeTextInput>) {
  return <NativeTextInput {...props} style={withFont(style, false)} />;
}
