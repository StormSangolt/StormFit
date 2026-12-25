/** Import screen for Hevy workout and body-measurement CSV exports. */
import { type RefObject, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { attempt, ok, type Result } from '@/lib/result';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import type { RepositoryDeps } from '@/modules/workout';
import { ConfirmDialog, PressableScale, ScreenSafeArea, ShakeView } from '@/lib/ui';
import type { GuardedCancel } from '@/lib/useLeaveGuard';

import { HEVY_IMPORT_ERRORS } from './errors';
import { parseHevyCsv } from './hevyCsv';
import { ExerciseLinkList } from './ExerciseLinkList';
import { importHevyWorkouts } from './importHevy';
import { ImportHighlightsView } from './ImportHighlightsView';
import { importHevyMeasurements, type MeasurementsPlan, planMeasurementsImport } from './importMeasurements';
import { type HevyMeasurementsFile, parseHevyMeasurementsCsv } from './measurementsCsv';
import { MeasurementsPreview } from './MeasurementsPreview';
import type { PickedFile } from './pickFile';
import { planHevyImport } from './plan';
import type { ExerciseLinks, HevyFile, ImportPlan, SkipNote } from './types';

interface Props {
  deps: RepositoryDeps;
  userId: string;
  /** Lets the user choose a file; `ok(null)` when they cancel. */
  pickFile: () => Promise<Result<PickedFile | null>>;
  onClose: () => void;
  onMakeRoutine: (workoutId: string) => void;
  /** Reports whether closing would discard linked exercises or interrupt a running import. */
  onUnsavedChange?: (unsaved: boolean) => void;
  /** Exposes the guarded cancel flow so route-level leave prevention (iOS pull-down) can invoke it. */
  cancelRef?: RefObject<GuardedCancel | null>;
}

type Step =
  | { step: 'choose' }
  | { step: 'reading' }
  | { step: 'preview'; name: string; file: HevyFile; plan: ImportPlan }
  | { step: 'done'; plan: ImportPlan }
  | { step: 'measurements'; name: string; file: HevyMeasurementsFile; plan: MeasurementsPlan }
  | { step: 'measurementsDone'; plan: MeasurementsPlan };

/**
 * Import from Hevy: choose the exported CSV (workouts or measurements), see
 * what will be added and what is left out, then import. Importing the same file
 * again adds nothing.
 */
export function HevyImportScreen({ deps, userId, pickFile, onClose, onMakeRoutine, onUnsavedChange, cancelRef }: Props) {
  const { t, i18n } = useTranslation('hevyImport');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [state, setState] = useState<Step>({ step: 'choose' });
  const [error, setError] = useState<string | null>(null);
  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  const [links, setLinks] = useState<ExerciseLinks>(new Map());

  const link = (file: HevyFile, name: string, title: string, exerciseId: string) => {
    const next = new Map(links).set(title, exerciseId);
    const plan = attempt(() => ok(planHevyImport(deps.db, userId, file, next)), HEVY_IMPORT_ERRORS.previewFailed, {
      flow: 'hevyImport',
      operation: 'link',
    });
    if (!plan.ok) {
      setError(t('error', { code: plan.code }));
      return;
    }
    setLinks(next);
    setState({ step: 'preview', name, file, plan: plan.value });
  };

  const choose = async () => {
    setError(null);
    setLinks(new Map());
    setState({ step: 'reading' });
    const picked = await pickFile();
    if (!picked.ok || !picked.value) {
      if (!picked.ok) setError(t('error', { code: picked.code }));
      setState({ step: 'choose' });
      return;
    }
    const { name, text } = picked.value;
    // Reading the file and the local database can fail; then the user gets the code and can choose again.
    const preview = attempt(
      (): Result<Step> => {
        const measurements = parseHevyMeasurementsCsv(text);
        if (measurements.ok) {
          const file = measurements.value;
          return ok({ step: 'measurements', name, file, plan: planMeasurementsImport(deps.db, userId, file, deps.now()) });
        }
        const parsed = parseHevyCsv(text);
        if (!parsed.ok) return parsed;
        return ok({ step: 'preview', name, file: parsed.value, plan: planHevyImport(deps.db, userId, parsed.value) });
      },
      HEVY_IMPORT_ERRORS.previewFailed,
      { flow: 'hevyImport', operation: 'preview' },
    );
    if (!preview.ok) {
      setError(t(preview.code === HEVY_IMPORT_ERRORS.notHevyCsv.code ? 'notHevy' : 'error', { code: preview.code }));
      setState({ step: 'choose' });
      return;
    }
    setState(preview.value);
  };

  const [shakeKey, setShakeKey] = useState(0);
  const [importing, setImporting] = useState(false);
  const [pendingDiscard, setPendingDiscard] = useState<{ proceed: () => void } | null>(null);

  const hasLinkedPreview = state.step === 'preview' && links.size > 0;
  const hasUnsaved = importing || hasLinkedPreview;
  useEffect(() => {
    onUnsavedChange?.(hasUnsaved);
  }, [hasUnsaved, onUnsavedChange]);

  const requestClose = useCallback(
    (proceed?: () => void) => {
      if (importing) return;
      const finishClose = proceed ?? onClose;
      if (!hasLinkedPreview) return finishClose();
      setPendingDiscard((current) => current ?? { proceed: finishClose });
    },
    [hasLinkedPreview, importing, onClose, setPendingDiscard],
  );

  useEffect(() => {
    if (!cancelRef) return;
    cancelRef.current = requestClose;
    return () => {
      cancelRef.current = null;
    };
  }, [cancelRef, requestClose]);

  useEffect(() => {
    if (!hasUnsaved || pendingDiscard !== null) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      requestClose();
      return true;
    });
    return () => sub.remove();
  }, [hasUnsaved, pendingDiscard, requestClose]);
  // A large export takes a few seconds: show the spinner first, then write.
  const runImport = (write: () => Result<Step>) => {
    setImporting(true);
    setTimeout(() => {
      const result = write();
      setImporting(false);
      if (!result.ok) {
        setError(t('error', { code: result.code }));
        setShakeKey((key) => key + 1);
        return;
      }
      setState(result.value);
    }, 0);
  };
  const importWorkouts = (file: HevyFile): Result<Step> => {
    const result = importHevyWorkouts(deps, userId, file, links);
    return result.ok ? ok({ step: 'done', plan: result.value }) : result;
  };
  const importMeasurements = (file: HevyMeasurementsFile): Result<Step> => {
    const result = importHevyMeasurements(deps, userId, file);
    return result.ok ? ok({ step: 'measurementsDone', plan: result.value }) : result;
  };

  // A title long enough to be cut would fill the screen.
  const shortTitle = (title: string) => (title.length > 40 ? `${title.slice(0, 40)}…` : title);

  const skipText = (note: SkipNote) => {
    switch (note.kind) {
      case 'badDate':
        return t('skip.badDate', { title: note.title, value: note.value });
      case 'invalidSets':
        return t('skip.invalidSets', { title: shortTitle(note.title), date: date.format(note.startedAt), count: note.count });
      case 'titleShortened':
        return t('skip.titleShortened', { title: shortTitle(note.title), date: date.format(note.startedAt) });
      case 'emptySets':
        return t('skip.emptySets', { count: note.count });
      case 'deferred':
        return t('skip.deferred', { title: note.title, date: date.format(note.startedAt), missing: note.missing.join(', ') });
      case 'emptyWorkout':
        return t('skip.emptyWorkout', { title: note.title, date: date.format(note.startedAt) });
      case 'duplicateInFile':
        return t('skip.duplicateInFile', { title: note.title, date: date.format(note.startedAt) });
    }
  };

  const skipped = (plan: ImportPlan) =>
    plan.skipped.length > 0 ? (
      <View style={styles.skipBox} testID="hevy-import-skipped">
        <Text style={styles.skipTitle}>{t('skip.title')}</Text>
        {plan.skipped.map((note, i) => (
          <Text key={i} style={styles.skipLine}>
            • {skipText(note)}
          </Text>
        ))}
      </View>
    ) : null;

  return (
    <ScreenSafeArea style={styles.screen} edges={['top', 'bottom']}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('title')}</Text>
        <View style={styles.card}>
          {error ? (
            <ShakeView shakeKey={shakeKey}>
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            </ShakeView>
          ) : null}

          {state.step === 'choose' || state.step === 'reading' ? (
            <>
              <Text style={styles.body}>{t('intro')}</Text>
              <PressableScale
                style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
                onPress={() => void choose()}
                disabled={state.step === 'reading'}
                accessibilityRole="button"
              >
                {state.step === 'reading' ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>{t('choose')}</Text>}
              </PressableScale>
            </>
          ) : null}

          {state.step === 'preview' ? (
            <>
              <Text style={styles.fileName}>{state.name}</Text>
              <Text style={styles.summary}>
                {t('preview.workouts', { count: state.plan.workouts.length })} {t('preview.sets', { count: state.plan.setCount })}
              </Text>
              {state.plan.alreadyImported > 0 ? <Text style={styles.body}>{t('preview.already', { count: state.plan.alreadyImported })}</Text> : null}
              <ExerciseLinkList
                db={deps.db}
                userId={userId}
                file={state.file}
                titles={state.plan.unmatched}
                links={links}
                onLink={(title, id) => link(state.file, state.name, title, id)}
              />
              {skipped(state.plan)}
              {state.plan.workouts.length > 0 ? (
                <View style={styles.list}>
                  {[...state.plan.workouts].reverse().map((w) => (
                    <Text key={w.startedAt.getTime()} style={styles.row}>
                      {date.format(w.startedAt)} · {w.title} · {t('preview.sets', { count: w.exercises.reduce((n, e) => n + e.sets.length, 0) })}
                    </Text>
                  ))}
                </View>
              ) : null}
              <PressableScale
                style={({ pressed }) => [
                  styles.primary,
                  pressed && styles.primaryPressed,
                  state.plan.workouts.length === 0 && styles.disabled,
                ]}
                disabled={state.plan.workouts.length === 0 || importing}
                onPress={() => runImport(() => importWorkouts(state.file))}
                accessibilityRole="button"
                accessibilityLabel={t('import', { count: state.plan.workouts.length })}
              >
                {importing ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={styles.primaryText}>{t('import', { count: state.plan.workouts.length })}</Text>
                )}
              </PressableScale>
              <Pressable style={styles.secondary} onPress={() => setState({ step: 'choose' })} disabled={importing} accessibilityRole="button">
                <Text style={styles.secondaryText}>{t('chooseOther')}</Text>
              </Pressable>
            </>
          ) : null}

          {state.step === 'measurements' ? (
            <>
              <Text style={styles.fileName}>{state.name}</Text>
              <MeasurementsPreview plan={state.plan} done={false} />
              <PressableScale
                style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed, state.plan.rows.length === 0 && styles.disabled]}
                disabled={state.plan.rows.length === 0 || importing}
                onPress={() => runImport(() => importMeasurements(state.file))}
                accessibilityRole="button"
                accessibilityLabel={t('measurements.import', { count: state.plan.rows.length })}
              >
                {importing ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={styles.primaryText}>{t('measurements.import', { count: state.plan.rows.length })}</Text>
                )}
              </PressableScale>
              <Pressable style={styles.secondary} onPress={() => setState({ step: 'choose' })} disabled={importing} accessibilityRole="button">
                <Text style={styles.secondaryText}>{t('chooseOther')}</Text>
              </Pressable>
            </>
          ) : null}
          {state.step === 'measurementsDone' ? <MeasurementsPreview plan={state.plan} done /> : null}

          {state.step === 'done' ? (
            <>
              <Text style={styles.summary}>
                {t('done.workouts', { count: state.plan.workouts.length })} {t('preview.sets', { count: state.plan.setCount })}
              </Text>
              {state.plan.alreadyImported > 0 ? <Text style={styles.body}>{t('preview.already', { count: state.plan.alreadyImported })}</Text> : null}
              <ImportHighlightsView
                db={deps.db}
                userId={userId}
                importedIds={state.plan.workouts.map((w) => w.id)}
                onMakeRoutine={onMakeRoutine}
              />
              {skipped(state.plan)}
            </>
          ) : null}

          <Pressable style={styles.secondary} onPress={() => requestClose()} disabled={importing} accessibilityRole="button">
            <Text style={styles.secondaryText}>{t(state.step === 'done' || state.step === 'measurementsDone' ? 'close' : 'cancel')}</Text>
          </Pressable>
        </View>
      </ScrollView>
      {pendingDiscard ? (
        <ConfirmDialog
          title={t('discardTitle')}
          message={t('discardMessage')}
          confirmLabel={t('discardConfirm')}
          cancelLabel={t('keepImporting')}
          destructive
          onConfirm={() => {
            const { proceed } = pendingDiscard;
            setPendingDiscard(null);
            proceed();
          }}
          onCancel={() => setPendingDiscard(null)}
        />
      ) : null}
    </ScreenSafeArea>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  container: { padding: spacing.screen, gap: 14, flexGrow: 1 },
  title: { fontSize: 26, fontWeight: '700', letterSpacing: -0.4, color: colors.text },
  card: {
    padding: spacing.card,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  body: { color: colors.text, lineHeight: 21 },
  fileName: { color: colors.textMuted, fontSize: 13 },
  summary: { fontSize: 17, fontWeight: '700', color: colors.text },
  error: { color: colors.danger, fontWeight: '600' },
  skipBox: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warningBorder,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    gap: 4,
  },
  skipTitle: { fontWeight: '700', color: colors.warningText },
  skipLine: { color: colors.warningText, lineHeight: 19 },
  list: { gap: 6 },
  row: { color: colors.neutralText, fontSize: 13, lineHeight: 19 },
  primary: {
    minHeight: 48,
    backgroundColor: colors.primary,
    padding: 14,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPressed: { backgroundColor: colors.primaryPressed },
  primaryText: { color: colors.onPrimary, fontSize: 15, fontWeight: '700' },
  disabled: { opacity: 0.4 },
  secondary: {
    minHeight: 44,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.neutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.text, fontWeight: '700' },
});
