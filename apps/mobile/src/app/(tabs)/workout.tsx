import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { PauseWhenHidden } from '@/db/PauseWhenHidden';
import { useDbQuery } from '@/db/useDbQuery';
import { notify } from '@/lib/ErrorView';
import { navPressProps, safePush } from '@/lib/navigation';
import { repositoryDeps } from '@/lib/repositoryDeps';
import { attempt } from '@/lib/result';
import { startEmptyAndOpen, startRoutineAndOpen } from '@/wiring/startRoutine';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { useAuth } from '@/modules/auth';
import { listLibraryEntries } from '@/modules/exercises';
import {
  addMissingRoutines,
  deleteRoutine,
  deleteRoutines,
  listRoutines,
  ROUTINE_ERRORS,
  RoutineList,
  saveRoutine,
  type RoutineTemplateDay,
  templateToRoutineDraft,
} from '@/modules/routines';
import { getActiveWorkoutId, UndoBar } from '@/modules/workout';
import { PressableScale, ScreenSafeArea } from '@/lib/ui';

const LIBRARY_TABLES = ['exercises'] as const;
const KEEP_POSITION = { minIndexForVisible: 0 } as const;

export default function WorkoutTab() {
  return (
    <PauseWhenHidden>
      <WorkoutTabContent />
    </PauseWhenHidden>
  );
}

function WorkoutTabContent() {
  const { t } = useTranslation('workout');
  const { t: tc } = useTranslation();
  const { t: tr } = useTranslation('routines');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const userId = useAuth().session?.user.id;
  const { db } = repositoryDeps;

  const activeId = useDbQuery(() => (userId ? getActiveWorkoutId(db, userId) : null), [userId]);
  const routines = useDbQuery(() => (userId ? listRoutines(db, userId) : []), [userId]);
  // From SQLite, since the library may have been fetched after sign-in (#365).
  const library = useDbQuery(() => listLibraryEntries(db), [], LIBRARY_TABLES);
  // The routines the last «Legg til hele programmet» made, while «Angre» is shown.
  const [addedIds, setAddedIds] = useState<string[] | null>(null);
  const dismissAdded = useCallback(() => setAddedIds(null), []);
  const removeRoutine = (routineId: string) => {
    if (!userId) return;
    const result = attempt(() => deleteRoutine(repositoryDeps, userId, routineId), ROUTINE_ERRORS.saveFailed, {
      flow: 'routine',
      operation: 'delete',
    });
    if (!result.ok) notify(tc('error.withCode', { code: result.code }));
  };
  const startEmpty = () => userId && startEmptyAndOpen(userId);
  const copyTemplate = (day: RoutineTemplateDay, name: string): boolean => {
    if (!userId) return false;
    const result = attempt(
      () => saveRoutine(repositoryDeps, userId, templateToRoutineDraft(day, name, library)),
      ROUTINE_ERRORS.saveFailed,
      { flow: 'routine', operation: 'copyTemplate' },
    );
    if (!result.ok) {
      notify(tc('error.withCode', { code: result.code }));
      return false;
    }
    return true;
  };

  const addProgram = (days: { day: RoutineTemplateDay; name: string }[]): boolean => {
    if (!userId) return false;
    const result = attempt(
      () =>
        addMissingRoutines(
          repositoryDeps,
          userId,
          days.map(({ day, name }) => templateToRoutineDraft(day, name, library)),
        ),
      ROUTINE_ERRORS.saveFailed,
      { flow: 'routine', operation: 'addProgram' },
    );
    if (!result.ok) {
      notify(tc('error.withCode', { code: result.code }));
      return false;
    }
    if (result.value.length > 0) setAddedIds(result.value);
    return true;
  };
  // Off while «Angre» removes routines: near the bottom, Android also moves the page up itself, and it would move twice.
  const [keepPosition, setKeepPosition] = useState(true);
  const undoAddProgram = () => {
    if (!userId || !addedIds) return;
    setKeepPosition(false);
    const result = attempt(() => deleteRoutines(repositoryDeps, userId, addedIds), ROUTINE_ERRORS.saveFailed, {
      flow: 'routine',
      operation: 'undoAddProgram',
    });
    if (!result.ok) {
      setKeepPosition(true);
      notify(tc('error.withCode', { code: result.code }));
    }
    setAddedIds(null);
  };

  return (
    <ScreenSafeArea style={styles.screen} edges={['top']}>
      <ScrollView
        testID="workout-home-scroll"
        style={styles.flex}
        contentContainerStyle={styles.container}
        // What you look at stays put when routines are added higher up (#375).
        maintainVisibleContentPosition={keepPosition ? KEEP_POSITION : undefined}
        // On again once the undone routines are gone from the page.
        onContentSizeChange={() => setKeepPosition(true)}
      >
        <View style={styles.header}>
          <Text style={styles.kicker}>{t('trainingHomeKicker')}</Text>
          <Text style={styles.title}>{t('trainingHomeTitle')}</Text>
        </View>
        {activeId ? (
          <View style={styles.activePanel}>
            <View style={styles.row}>
              <PressableScale
                style={({ pressed }) => [styles.button, styles.grow, pressed && styles.buttonPressed]}
                {...navPressProps('/workout/active')}
                accessibilityRole="button"
              >
                <Text style={styles.buttonText}>{t('resume')}</Text>
              </PressableScale>
              <PressableScale
                style={({ pressed }) => [styles.secondary, styles.grow, pressed && styles.secondaryPressed]}
                onPress={startEmpty}
                accessibilityRole="button"
              >
                <Text style={styles.secondaryText}>{t('startNewEmpty')}</Text>
              </PressableScale>
            </View>
          </View>
        ) : (
          <View style={styles.startPanel}>
            <Text style={styles.startPrompt}>{t('trainingHomePrompt')}</Text>
            <PressableScale
              style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
              onPress={startEmpty}
              accessibilityRole="button"
            >
              <Text style={styles.buttonText}>{t('startEmpty')}</Text>
              <Text style={styles.buttonArrow}>→</Text>
            </PressableScale>
          </View>
        )}
        <RoutineList
          routines={routines}
          templateLibrary={library}
          onOpen={(id) => safePush({ pathname: '/routine/[id]', params: { id } })}
          onStart={(id) => userId && startRoutineAndOpen(userId, id)}
          onNew={() => safePush('/routine/edit')}
          onEdit={(id) => safePush({ pathname: '/routine/edit', params: { id } })}
          onDelete={removeRoutine}
          onCopyTemplate={copyTemplate}
          onAddProgram={addProgram}
        />
      </ScrollView>
      {addedIds ? (
        <UndoBar
          key={addedIds[0]}
          id={addedIds[0]!}
          message={tr('templates.routinesAdded', { count: addedIds.length })}
          onUndo={undoAddProgram}
          onDismiss={dismissAdded}
        />
      ) : null}
    </ScreenSafeArea>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  container: { padding: spacing.screen, gap: spacing.section, backgroundColor: colors.background, flexGrow: 1 },
  header: { gap: 4, marginBottom: 2 },
  kicker: { color: colors.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  title: { color: colors.text, fontSize: 28, fontWeight: '700', letterSpacing: -0.5 },
  startPanel: {
    padding: spacing.card,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  activePanel: {
    padding: spacing.card,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  startPrompt: { color: colors.text, fontSize: 16, fontWeight: '700' },
  button: {
    minHeight: 52,
    paddingHorizontal: 18,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPressed: { backgroundColor: colors.primaryPressed },
  buttonText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700', textAlign: 'center' },
  buttonArrow: { position: 'absolute', right: 18, color: colors.onPrimary, fontSize: 20, fontWeight: '600' },
  // Side by side when both labels fit on one line, otherwise below each other.
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.compact },
  grow: { flexGrow: 1 },
  secondary: {
    minHeight: 52,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryPressed: { backgroundColor: colors.surfaceMuted },
  secondaryText: { color: colors.primary, fontSize: 14, fontWeight: '700', textAlign: 'center' },
});

// Show a friendly error page instead of the red crash screen.
export { ScreenErrorBoundary as ErrorBoundary } from '@/lib/ErrorView';
