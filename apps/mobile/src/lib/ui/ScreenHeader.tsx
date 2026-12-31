/** The app's top bar, straight on the weather map: an arrow back and the name, or one action on each side of it (#224). */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { spacing, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';

import { PRESSED } from './motion';
import { Text } from './Text';

export interface ScreenHeaderProps {
  title: string;
  /** Shows the arrow back, with the name next to it. For every screen that is not a task to finish or cancel. */
  onBack?: () => void;
  backTestID?: string;
  /** Without `onBack`: usually a small text `Button`, «Avbryt». */
  left?: ReactNode;
  /** Usually a small `Button`: the main action, such as «Opprett». With `onBack`, icon buttons too. */
  right?: ReactNode;
}

export function ScreenHeader({ title, onBack, backTestID, left, right }: ScreenHeaderProps) {
  const { colors } = useTheme();
  const { t } = useTranslation();

  if (onBack) {
    return (
      <View style={styles.page}>
        <Pressable
          testID={backTestID}
          accessibilityRole="button"
          accessibilityLabel={t('back')}
          onPress={onBack}
          hitSlop={8}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Svg width={13} height={21} viewBox="0 0 13 21" accessible={false}>
            <Path d="M11 2L2.5 10.5L11 19" stroke={colors.text} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Pressable>
        <Text accessibilityRole="header" numberOfLines={2} style={[styles.pageTitle, { color: colors.text }]}>
          {title}
        </Text>
        {right}
      </View>
    );
  }

  return (
    <View style={styles.header}>
      <View style={styles.left}>{left}</View>
      <Text accessibilityRole="header" numberOfLines={1} style={[typography.heading, styles.title, { color: colors.text }]}>
        {title}
      </Text>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const SIDE_WIDTH = 72;

const styles = StyleSheet.create({
  page: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingLeft: spacing.screen - 14,
    paddingRight: spacing.screen,
    paddingVertical: 6,
  },
  // The arrow itself lines up with the left edge of what is below.
  back: { width: TOUCH_TARGET, height: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center' },
  pageTitle: { flex: 1, fontSize: 22, lineHeight: 26, fontWeight: '700' },
  pressed: PRESSED,
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 56,
    paddingHorizontal: spacing.screen,
    paddingVertical: 6,
  },
  // Both sides grow from the same width, so the title stays in the middle; a long title is cut, not the actions.
  left: { flexGrow: 1, flexShrink: 0, flexBasis: SIDE_WIDTH, alignItems: 'flex-start' },
  right: { flexGrow: 1, flexShrink: 0, flexBasis: SIDE_WIDTH, alignItems: 'flex-end' },
  title: { flexShrink: 1, textAlign: 'center' },
});
