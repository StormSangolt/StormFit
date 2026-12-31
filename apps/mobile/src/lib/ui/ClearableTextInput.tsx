import { SymbolView } from 'expo-symbols';
import { type ComponentRef, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, type TextInputProps, type TextStyle, View, type ViewStyle } from 'react-native';

import { useTheme } from '@/lib/theme';
import { TextInput } from './Text';

interface Props extends Omit<TextInputProps, 'value' | 'onChangeText' | 'clearButtonMode'> {
  value: string;
  onChangeText: (text: string) => void;
  /** Show the clear button only while the field has focus, so stored text is not cleared by accident. */
  clearWhileEditingOnly?: boolean;
}

/** Room for the button inside the field, so text never runs under it. */
const CLEAR_SPACE = 38;

/** Style keys that place the field among its siblings; they belong on the wrapper, not on the input. */
const OUTER_KEYS = [
  'margin',
  'marginHorizontal',
  'marginVertical',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'flex',
  'alignSelf',
] as const satisfies readonly (keyof ViewStyle & keyof TextStyle)[];

function splitStyle(style: TextInputProps['style']): { outer: ViewStyle; inner: TextStyle } {
  const inner: Record<string, unknown> = { ...StyleSheet.flatten(style) };
  const outer: Record<string, unknown> = {};
  for (const key of OUTER_KEYS) {
    if (inner[key] === undefined) continue;
    outer[key] = inner[key];
    delete inner[key];
  }
  return { outer: outer as ViewStyle, inner: inner as TextStyle };
}

/** Text field with a button that clears all text and keeps the keyboard open (#141). Not for number fields. */
export function ClearableTextInput({
  value,
  onChangeText,
  clearWhileEditingOnly = false,
  style,
  onFocus,
  onBlur,
  ...props
}: Props) {
  const { t } = useTranslation('common');
  const { colors } = useTheme();
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const { outer, inner } = splitStyle(style);
  const showClear = value.length > 0 && (focused || !clearWhileEditingOnly);

  return (
    <View style={outer}>
      <TextInput
        {...props}
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        style={[inner, styles.input]}
      />
      {showClear ? (
        <Pressable
          onPress={() => {
            onChangeText('');
            inputRef.current?.focus();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('clearText')}
          style={[styles.clear, props.multiline && styles.clearMultiline]}
        >
          <SymbolView
            name={{ ios: 'xmark.circle.fill', android: 'cancel', web: 'cancel' }}
            tintColor={colors.textMuted}
            size={18}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { paddingRight: CLEAR_SPACE },
  clear: { position: 'absolute', top: 0, bottom: 0, right: 0, width: CLEAR_SPACE, alignItems: 'center', justifyContent: 'center' },
  clearMultiline: { bottom: undefined, height: 40 },
});
