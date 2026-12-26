import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { ConfirmDialog, EmptyState, PressableScale, PRESSED } from '@/lib/ui';
import type { LibraryEntry } from '@/modules/exercises';

import { RoutineMenu } from './RoutineMenu';
import type { RoutineView } from './routineStorage';
import { TemplateBadge } from './TemplateBadge';
import {
  availableTemplates,
  isTemplateDayAdded,
  type RoutineTemplateDay,
  type RoutineTemplateProgram,
  type TemplateDayId,
  templateExerciseName,
} from './templates';

interface Props {
  routines: RoutineView[];
  onOpen: (routineId: string) => void;
  /** The start button on the card: starts the routine with one tap. */
  onStart: (routineId: string) => void;
  onNew: () => void;
  /** With `onDelete`, gives each card a «⋯» menu. */
  onEdit?: (routineId: string) => void;
  /** Called after the user has confirmed. */
  onDelete?: (routineId: string) => void;
  /** Copies one ready-made template day into a new routine, named `name`. Return false if saving failed. */
  onCopyTemplate?: (day: RoutineTemplateDay, name: string) => boolean | void;
  /** Adds every day of a program that is missing. Return false if saving failed. */
  onAddProgram?: (days: { day: RoutineTemplateDay; name: string }[]) => boolean | void;
  /** Library the ready-made programs are looked up in; programs with a missing exercise are hidden. */
  templateLibrary?: readonly LibraryEntry[];
}

const NO_LIBRARY: readonly LibraryEntry[] = [];

/** The user's routines as compact cards: name, the exercises in order, and a start button. Tapping the rest of the card opens the preview. */
export function RoutineList({
  routines,
  onOpen,
  onStart,
  onNew,
  onEdit,
  onDelete,
  onCopyTemplate,
  onAddProgram,
  templateLibrary = NO_LIBRARY,
}: Props) {
  const { t } = useTranslation('routines');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const templates = useMemo(() => availableTemplates(templateLibrary), [templateLibrary]);
  // Days copied since the routine list last changed: blocks a double tap before the new routine shows up.
  const copyingRef = useRef(new Set<TemplateDayId>());
  useEffect(() => {
    copyingRef.current.clear();
  }, [routines]);

  const [menuFor, setMenuFor] = useState<RoutineView | null>(null);
  const [deleting, setDeleting] = useState<RoutineView | null>(null);

  const handleCopy = (day: RoutineTemplateDay, name: string) => {
    if (!onCopyTemplate || copyingRef.current.has(day.id) || isTemplateDayAdded(routines, { id: day.id, name })) return;
    copyingRef.current.add(day.id);
    if (onCopyTemplate(day, name) === false) copyingRef.current.delete(day.id);
  };

  const handleAddProgram = (program: RoutineTemplateProgram) => {
    const missing = program.days
      .map((day) => ({ day, name: t(`templates.days.${day.id}`) }))
      .filter(({ day, name }) => !copyingRef.current.has(day.id) && !isTemplateDayAdded(routines, { id: day.id, name }));
    if (!onAddProgram || missing.length === 0) return;
    missing.forEach(({ day }) => copyingRef.current.add(day.id));
    if (onAddProgram(missing) === false) missing.forEach(({ day }) => copyingRef.current.delete(day.id));
  };
  // Two siblings, not one wrapper: the screen's scroll view then keeps the programs in place when routines are added
  // above them (`maintainVisibleContentPosition` looks at its direct children, #375).
  return (
    <>
    <View style={styles.container} testID="routine-list">
      <View style={styles.header}>
        <Text style={styles.title}>{t('title')}</Text>
      </View>
      {routines.length === 0 ? (
        <EmptyState
          testID="routines-empty-state"
          icon={{ ios: 'list.bullet.rectangle', android: 'view_list', web: 'view_list' }}
          title={t('emptyTitle')}
          description={t('empty')}
          actionLabel={t('emptyAction')}
          onAction={onNew}
          actionTestID="routine-new-button"
        />
      ) : (
        <>
          {routines.map((r) => (
            <PressableScale
              key={r.id}
              testID={`routine-card-${r.id}`}
              style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
              onPress={() => onOpen(r.id)}
              accessibilityRole="button"
            >
              <View style={styles.info}>
                <View style={styles.nameRow}>
                  <Text style={styles.name} numberOfLines={1}>
                    {r.name}
                  </Text>
                  {r.templateDayId ? <TemplateBadge /> : null}
                </View>
                <Text style={styles.exercises} numberOfLines={2}>
                  {r.exercises.map((e) => e.name).join(', ')}
                </Text>
              </View>
              {onEdit && onDelete ? (
                <Pressable
                  testID={`routine-menu-button-${r.id}`}
                  style={({ pressed }) => [styles.more, pressed && styles.morePressed]}
                  onPress={() => setMenuFor(r)}
                  accessibilityRole="button"
                  accessibilityLabel={t('menu.open', { name: r.name })}
                >
                  <Text style={styles.moreText}>⋯</Text>
                </Pressable>
              ) : null}
              <PressableScale
                style={({ pressed }) => [styles.start, pressed && styles.startPressed]}
                onPress={() => onStart(r.id)}
                accessibilityRole="button"
                accessibilityLabel={t('startNamed', { name: r.name })}
              >
                <Text style={styles.startText}>{t('startShort')}</Text>
              </PressableScale>
            </PressableScale>
          ))}
          <Pressable
            testID="routine-new-button"
            style={({ pressed }) => [styles.newButton, pressed && styles.newButtonPressed]}
            onPress={onNew}
            accessibilityRole="button"
          >
            <Text style={styles.newButtonText}>{t('new')}</Text>
          </Pressable>
        </>
      )}
    </View>
      {onCopyTemplate && templates.length > 0 ? (
        <View style={styles.templates} testID="routine-templates">
          <Text style={styles.title}>{t('templates.title')}</Text>
          {templates.map((program) => {
            const programName = t(`templates.programs.${program.id}`);
            const allAdded = program.days.every((day) =>
              isTemplateDayAdded(routines, { id: day.id, name: t(`templates.days.${day.id}`) }),
            );
            return (
            <View key={program.id} style={styles.programCard} testID={`routine-template-${program.id}`}>
              <Text style={styles.programName}>{programName}</Text>
              {onAddProgram ? (
                <Pressable
                  testID={`routine-template-add-program-${program.id}`}
                  style={({ pressed }) => [
                    styles.copyButton,
                    allAdded && styles.copyButtonAdded,
                    pressed && !allAdded && styles.copyButtonPressed,
                  ]}
                  onPress={() => handleAddProgram(program)}
                  disabled={allAdded}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: allAdded }}
                  accessibilityLabel={
                    allAdded
                      ? t('templates.programAddedNamed', { name: programName })
                      : t('templates.addProgramNamed', { name: programName })
                  }
                >
                  <Text style={[styles.copyText, allAdded && styles.copyTextAdded]}>
                    {allAdded ? t('templates.programAdded') : t('templates.addProgram')}
                  </Text>
                </Pressable>
              ) : null}
              {program.days.map((day) => {
                const dayName = t(`templates.days.${day.id}`);
                const totalSets = day.exercises.reduce((sum, exercise) => sum + exercise.sets, 0);
                const added = isTemplateDayAdded(routines, { id: day.id, name: dayName });
                return (
                  <View key={day.id} style={styles.dayCard} testID={`routine-template-day-${day.id}`}>
                    <Text style={styles.dayName}>{dayName}</Text>
                    <Text style={styles.daySummary}>
                      {t('templates.summary', { exercises: day.exercises.length, sets: totalSets })}
                    </Text>
                    <Text style={styles.dayExercises} numberOfLines={3}>
                      {day.exercises
                        .map(
                          (exercise) =>
                            `${templateExerciseName(exercise.hevyId, templateLibrary)} (${t('editor.sets', { count: exercise.sets })})`,
                        )
                        .join(' · ')}
                    </Text>
                    <Pressable
                      testID={`routine-template-copy-${day.id}`}
                      style={({ pressed }) => [
                        styles.copyButton,
                        added && styles.copyButtonAdded,
                        pressed && !added && styles.copyButtonPressed,
                      ]}
                      onPress={() => handleCopy(day, dayName)}
                      disabled={added}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: added }}
                      accessibilityLabel={
                        added ? t('templates.addedNamed', { name: dayName }) : t('templates.copyNamed', { name: dayName })
                      }
                    >
                      <Text style={[styles.copyText, added && styles.copyTextAdded]}>
                        {added ? t('templates.added') : t('templates.copy')}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </View>
            );
          })}
        </View>
      ) : null}
      {menuFor ? (
        <RoutineMenu
          routineName={menuFor.name}
          onEdit={() => onEdit?.(menuFor.id)}
          onDelete={() => setDeleting(menuFor)}
          onClose={() => setMenuFor(null)}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          title={t('editor.deleteTitle')}
          message={t('editor.deleteMessage', { name: deleting.name })}
          confirmLabel={t('editor.deleteConfirm')}
          cancelLabel={t('editor.keepEditing')}
          destructive
          onConfirm={() => {
            setDeleting(null);
            onDelete?.(deleting.id);
          }}
          onCancel={() => setDeleting(null)}
        />
      ) : null}
    </>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: { gap: spacing.compact },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  newButton: {
    marginTop: 4,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newButtonPressed: PRESSED,
  newButtonText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  cardPressed: PRESSED,
  info: { flex: 1, padding: spacing.card, gap: 4 },
  more: { minWidth: 40, minHeight: 44, marginRight: 4, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  morePressed: { backgroundColor: colors.neutral },
  moreText: { fontSize: 20, fontWeight: '700', color: colors.textMuted },
  start: {
    marginRight: 12,
    minHeight: 38,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
    justifyContent: 'center',
  },
  startPressed: { backgroundColor: colors.primaryPressed },
  startText: { color: colors.onPrimary, fontSize: 13, fontWeight: '700' },
  // Wraps: next to a long name the badge goes on its own line instead of cutting the name shorter.
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, rowGap: 4 },
  name: { maxWidth: '100%', fontSize: 16, fontWeight: '700', color: colors.text },
  exercises: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  templates: { gap: spacing.compact, marginTop: spacing.compact },
  programCard: {
    padding: 14,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  programName: { fontSize: 16, fontWeight: '700', color: colors.text },
  dayCard: {
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 6,
  },
  dayName: { fontSize: 15, fontWeight: '700', color: colors.text },
  daySummary: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  dayExercises: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
  copyButton: {
    alignSelf: 'flex-start',
    marginTop: 2,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  copyButtonPressed: PRESSED,
  copyButtonAdded: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  copyText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  copyTextAdded: { color: colors.textMuted },
});
