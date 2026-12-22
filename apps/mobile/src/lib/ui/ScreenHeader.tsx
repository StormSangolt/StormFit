/** The app's top bar: one action on each side and the screen's name in the middle (#224). */
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { spacing, typography, useTheme } from '@/lib/theme';

export interface ScreenHeaderProps {
  title: string;
  /** Usually a small text `Button`: «Avbryt» or «Tilbake». */
  left?: ReactNode;
  /** Usually a small `Button`: the main action, such as «Opprett». */
  right?: ReactNode;
}

export function ScreenHeader({ title, left, right }: ScreenHeaderProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.header, { backgroundColor: colors.surface }]}>
      <View style={styles.left}>{left}</View>
      <Text accessibilityRole="header" numberOfLines={1} style={[typography.heading, styles.title, { color: colors.text }]}>
        {title}
      </Text>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

const SIDE_WIDTH = 84;

const styles = StyleSheet.create({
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
