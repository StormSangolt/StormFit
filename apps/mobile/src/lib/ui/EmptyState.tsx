import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { radius, spacing, type ThemeColors, typography, useTheme } from '@/lib/theme';

import { PressableScale } from './PressableScale';
import { Text } from './Text';
import { WeatherMap } from './WeatherMap';

export interface EmptyStateProps {
  icon: SymbolViewProps['name'];
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  testID?: string;
  actionTestID?: string;
}

/** What a screen says when it has nothing to show: still air on the map, a title, and what to do about it. */
export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  testID,
  actionTestID,
}: EmptyStateProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.card} testID={testID}>
      <WeatherMap wind={0} opacity={0.7} />
      <View style={styles.iconWrap} accessible={false}>
        <SymbolView name={icon} tintColor={colors.onPrimary} size={22} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}
      {actionLabel && onAction ? (
        <PressableScale
          testID={actionTestID}
          accessibilityRole="button"
          onPress={onAction}
          style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
        >
          <Text style={styles.buttonText}>{actionLabel}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      padding: spacing.section,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      alignItems: 'flex-start',
      gap: spacing.compact,
      overflow: 'hidden',
    },
    iconWrap: {
      width: 60,
      height: 36,
      borderRadius: radius.pill,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 6,
    },
    title: {
      ...typography.title,
      color: colors.text,
    },
    description: {
      fontSize: 15,
      lineHeight: 21,
      color: colors.textMuted,
    },
    button: {
      marginTop: 10,
      minHeight: 48,
      paddingVertical: 10,
      paddingHorizontal: 18,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    buttonPressed: {
      backgroundColor: colors.primaryPressed,
    },
    buttonText: {
      color: colors.onPrimary,
      fontSize: 15,
      fontWeight: '700',
    },
  });
