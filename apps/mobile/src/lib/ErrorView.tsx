/** Friendly error fallback screen, route ErrorBoundary and shared non-blocking `notify()` toast. */
import type { ErrorBoundaryProps } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { reportScreenError } from './screenError';
import { radius, spacing, type ThemeColors, useTheme } from './theme';
import { PressableScale, showToast } from './ui';

/** Friendly error page: what happened, the code, and «Prøv igjen». */
export function ErrorView({ code, onRetry }: { code: string; onRetry: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>{t('error.title')}</Text>
        <Text style={styles.code}>{t('error.code', { code })}</Text>
        <PressableScale style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]} onPress={onRetry}>
          <Text style={styles.buttonText}>{t('error.retry')}</Text>
        </PressableScale>
      </View>
    </View>
  );
}

/**
 * Export as `ErrorBoundary` from a route file: expo-router shows it instead
 * of the red crash screen when that screen throws while rendering.
 */
export function ScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  // Log once per error, with the same code the page shows.
  const [code] = useState(() => reportScreenError(error));
  return <ErrorView code={code} onRetry={() => void retry()} />;
}

/** A short message that disappears on its own without blocking the screen, on both iOS and Android. */
export function notify(message: string) {
  showToast(message);
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.screen, backgroundColor: colors.background },
  card: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    gap: 12,
    padding: 24,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { fontSize: 20, fontWeight: '700', color: colors.text, textAlign: 'center' },
  code: { color: colors.textMuted, fontSize: 13 },
  button: {
    marginTop: 6,
    minHeight: 46,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    justifyContent: 'center',
  },
  buttonPressed: { backgroundColor: colors.primaryPressed },
  buttonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
});
