import '@/i18n';

import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { db, useLocalDbMigrations } from '@/db';
import { initCrashReporting, wrapApp } from '@/lib/crashReporting';
import { useAppFonts } from '@/lib/fonts';
import { ErrorView } from '@/lib/ErrorView';
import { ConfirmDialogHost, ToastHost, Text } from '@/lib/ui';
import { log } from '@/lib/log';
import { PreferencesProvider } from '@/lib/preferences';
import { APP_ERRORS } from '@/lib/result';
import { appRestTimer } from '@/wiring/appRestTimer';
import { useTheme } from '@/lib/theme';
import { AuthProvider, useAuth } from '@/modules/auth';
import { useExerciseLibrarySeed } from '@/modules/exercises';

initCrashReporting();

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';

function RootNavigator() {
  const { session, isLoading, errorCode, retry } = useAuth();
  const { colors } = useTheme();
  const userId = session?.user.id ?? null;
  const reducedMotion = useReducedMotion();
  // The rest timer is the signed-in user's: theirs carries on after a restart, and it stops on sign out or a user switch.
  useEffect(() => {
    if (!isLoading) appRestTimer.setUser(userId);
  }, [isLoading, userId]);
  if (isLoading) return <Centered><ActivityIndicator color={colors.primary} /></Centered>;
  if (errorCode) return <ErrorView code={errorCode} onRetry={retry} />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
      <Stack.Protected guard={session !== null}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="calendar" />
        <Stack.Screen name="body-weight" />
        <Stack.Screen name="stats/index" />
        <Stack.Screen name="stats/[exerciseId]" />
        <Stack.Screen name="users/index" />
        <Stack.Screen name="users/[id]" />
        <Stack.Screen name="users/requests" />
        <Stack.Screen name="feed/[id]" />
        <Stack.Screen name="workout/active" options={{ animation: reducedMotion ? 'none' : 'slide_from_bottom' }} />
        <Stack.Screen name="workout/[id]" />
        <Stack.Screen name="workout/edit" />
        <Stack.Screen name="exercise-picker" options={{ presentation: 'modal' }} />
        {/* From the side on Android: often opened on top of the picker, which itself comes from below (#225). */}
        <Stack.Screen
          name="exercise/[id]"
          options={{ presentation: 'modal', animation: Platform.OS === 'android' ? (reducedMotion ? 'none' : 'slide_from_right') : 'default' }}
        />
        <Stack.Screen name="routine/[id]" />
        <Stack.Screen name="routine/edit" options={{ presentation: 'modal' }} />
        <Stack.Screen name="hevy-key" />
        <Stack.Screen name="import-hevy" options={{ presentation: 'modal' }} />
      </Stack.Protected>
      <Stack.Protected guard={session === null}>
        <Stack.Screen name="(auth)" />
      </Stack.Protected>
      {/* Open with and without a session. Last, so the app never starts here: the first open screen is the start screen. */}
      <Stack.Screen name="privacy" />
    </Stack>
  );
}

function RootShell() {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const migrations = useLocalDbMigrations();
  const library = useExerciseLibrarySeed(db, migrations.success);
  const fontsReady = useAppFonts();
  const error = migrations.error ?? library.error;
  useEffect(() => {
    if (!error) return;
    log.error(APP_ERRORS.localDb.meaning, {
      code: APP_ERRORS.localDb.code,
      flow: 'startup',
      operation: migrations.error ? 'migrations' : 'exerciseLibrary',
      error,
    });
  }, [error, migrations.error]);
  let content;
  if (error) {
    content = (
      <Centered>
        <Text style={[styles.errorText, { color: colors.text }]}>{t('error.localDb', { message: error.message })}</Text>
      </Centered>
    );
  } else if (!library.ready || !fontsReady) {
    content = <Centered><ActivityIndicator color={colors.primary} /></Centered>;
  } else {
    content = (
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    );
  }

  return (
    <GestureHandlerRootView style={[styles.flex, { backgroundColor: colors.background }]}>
      <SafeAreaProvider>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        {content}
        <ToastHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function RootLayout() {
  return (
    <PreferencesProvider>
      <RootShell />
      <ConfirmDialogHost />
    </PreferencesProvider>
  );
}

export default wrapApp(RootLayout);

function Centered({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <View style={[styles.centered, { backgroundColor: colors.background }]}>{children}</View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  errorText: { textAlign: 'center', lineHeight: 21 },
});
