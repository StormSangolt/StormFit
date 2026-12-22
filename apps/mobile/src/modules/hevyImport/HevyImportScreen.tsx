import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { attempt, ok, type Result } from '@/lib/result';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import type { RepositoryDeps } from '@/modules/workout';
import { ShakeView } from '@/lib/ui';

import { HEVY_IMPORT_ERRORS } from './errors';
import { parseHevyCsv } from './hevyCsv';
import { ExerciseLinkList } from './ExerciseLinkList';
import { importHevyWorkouts } from './importHevy';
import type { PickedFile } from './pickFile';
import { planHevyImport } from './plan';
import type { ExerciseLinks, HevyFile, ImportPlan, SkipNote } from './types';

interface Props {
  deps: RepositoryDeps;
  userId: string;
  /** Lets the user choose a file; `ok(null)` when they cancel. */
  pickFile: () => Promise<Result<PickedFile | null>>;
  onClose: () => void;
}

type Step =
  | { step: 'choose' }
  | { step: 'reading' }
  | { step: 'preview'; name: string; file: HevyFile; plan: ImportPlan }
  | { step: 'done'; plan: ImportPlan };

/**
 * Import from Hevy: choose the exported CSV, see how many workouts and sets
 * will be added and what is left out, then import. Importing the same file
 * again adds nothing.
 */
export function HevyImportScreen({ deps, userId, pickFile, onClose }: Props) {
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
      () => {
        const parsed = parseHevyCsv(text);
        return parsed.ok ? ok({ file: parsed.value, plan: planHevyImport(deps.db, userId, parsed.value) }) : parsed;
      },
      HEVY_IMPORT_ERRORS.previewFailed,
      { flow: 'hevyImport', operation: 'preview' },
    );
    if (!preview.ok) {
      setError(t(preview.code === HEVY_IMPORT_ERRORS.notHevyCsv.code ? 'notHevy' : 'error', { code: preview.code }));
      setState({ step: 'choose' });
      return;
    }
    setState({ step: 'preview', name, ...preview.value });
  };

  const [shakeKey, setShakeKey] = useState(0);
  const [importing, setImporting] = useState(false);
  // A large export takes a few seconds: show the spinner first, then write.
  const runImport = (file: HevyFile) => {
    setImporting(true);
    setTimeout(() => {
      const result = importHevyWorkouts(deps, userId, file, links);
      setImporting(false);
      if (!result.ok) {
        setError(t('error', { code: result.code }));
        setShakeKey((key) => key + 1);
        return;
      }
      setState({ step: 'done', plan: result.value });
    }, 0);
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
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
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
              <Pressable
                style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
                onPress={() => void choose()}
                disabled={state.step === 'reading'}
                accessibilityRole="button"
              >
                {state.step === 'reading' ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.primaryText}>{t('choose')}</Text>}
              </Pressable>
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
              <Pressable
                style={({ pressed }) => [
                  styles.primary,
                  pressed && styles.primaryPressed,
                  state.plan.workouts.length === 0 && styles.disabled,
                ]}
                disabled={state.plan.workouts.length === 0 || importing}
                onPress={() => runImport(state.file)}
                accessibilityRole="button"
                accessibilityLabel={t('import', { count: state.plan.workouts.length })}
              >
                {importing ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={styles.primaryText}>{t('import', { count: state.plan.workouts.length })}</Text>
                )}
              </Pressable>
              <Pressable style={styles.secondary} onPress={() => setState({ step: 'choose' })} disabled={importing} accessibilityRole="button">
                <Text style={styles.secondaryText}>{t('chooseOther')}</Text>
              </Pressable>
            </>
          ) : null}

          {state.step === 'done' ? (
            <>
              <Text style={styles.summary}>
                {t('done.workouts', { count: state.plan.workouts.length })} {t('preview.sets', { count: state.plan.setCount })}
              </Text>
              {skipped(state.plan)}
            </>
          ) : null}

          <Pressable style={styles.secondary} onPress={onClose} accessibilityRole="button">
            <Text style={styles.secondaryText}>{t(state.step === 'done' ? 'close' : 'cancel')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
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
