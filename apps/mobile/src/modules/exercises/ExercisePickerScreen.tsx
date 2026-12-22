import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AppDb } from '@/db';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { ClearableTextInput, DismissKeyboard } from '@/lib/ui';

import { CreateExerciseForm } from './CreateExerciseForm';
import type { CreateExerciseDeps } from './customExerciseStorage';
import { ExerciseArtwork } from './ExerciseArtwork';
import { sortBySimilarity } from './similar';
import { buildExercisePickerSections, getRecentExerciseUsage } from './recent';
import {
  type Equipment,
  equipmentTypes,
  type ExerciseListItem,
  type MuscleGroup,
  muscleGroups,
  searchExercises,
} from './search';

interface ListProps {
  db: AppDb;
  userId?: string;
  /** Exercise ids already in the current workout; dimmed, shown with an «In workout» badge and not selectable (#146). */
  alreadyInWorkoutIds?: ReadonlySet<string>;
  /** Replace mode (#28): pick one exercise; similar ones (muscle, then equipment) come first. */
  replacing?: ExerciseListItem;
  /** Opens the exercise detail page without selecting or adding the exercise. Hidden when omitted. */
  onShowExercise?: (exerciseId: string) => void;
  /** Picked exercise ids, in order; each shows its number. */
  selected: readonly string[];
  onToggle: (exerciseId: string) => void;
  /** An own exercise was just made with «Opprett øvelse» (#26). */
  onCreated: (exerciseId: string) => void;
  /** Clock and ids for «Opprett øvelse»; tests pass fixed ones. */
  createDeps?: Omit<CreateExerciseDeps, 'db'>;
  /** Hides the filter chips to leave room for results; a chosen filter still applies. */
  hideFilters?: boolean;
}

interface Props extends Omit<ListProps, 'selected' | 'onToggle' | 'onCreated'> {
  onConfirm: (exerciseIds: string[]) => void;
  onCancel: () => void;
}

/** Search field, filter chips and the exercise list; also embedded in the new routine editor (#72). */
export function ExercisePickerList({
  db,
  userId,
  alreadyInWorkoutIds,
  replacing,
  onShowExercise,
  selected,
  onToggle,
  onCreated,
  createDeps,
  hideFilters,
}: ListProps) {
  const { t } = useTranslation('exercises');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [creating, setCreating] = useState(false);
  /** Goes up for each exercise made here, so the list is read again. */
  const [createdCount, setCreatedCount] = useState(0);

  const results = useMemo(
    () => searchExercises(db, { query, muscle, equipment, userId }),
    // `createdCount` is not used in the search; it makes the list read the database again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db, query, muscle, equipment, userId, createdCount],
  );
  const recentUsage = useMemo(() => (userId ? getRecentExerciseUsage(db, userId) : []), [db, userId]);
  const sections = useMemo(
    () =>
      replacing
        ? replaceSections(sortBySimilarity(results, replacing), replacing)
        : buildExercisePickerSections(results, recentUsage, { query, muscle, equipment }),
    [results, recentUsage, query, muscle, equipment, replacing],
  );

  return (
    <>
      <ClearableTextInput
        style={styles.search}
        placeholder={t('search')}
        placeholderTextColor={colors.placeholder}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        autoCapitalize="none"
      />

      {hideFilters ? null : (
        <>
          <ChipRow
            allLabel={t('allMuscles')}
            options={muscleGroups.map((m) => ({ key: m, label: t(`muscle.${m}`) }))}
            value={muscle}
            onChange={setMuscle}
            styles={styles}
          />
          <ChipRow
            allLabel={t('allEquipment')}
            options={equipmentTypes.map((e) => ({ key: e, label: t(`equipment.${e}`) }))}
            value={equipment}
            onChange={setEquipment}
            styles={styles}
          />
        </>
      )}

      {userId ? (
        <Pressable style={styles.create} onPress={() => setCreating(true)} accessibilityRole="button">
          <Text style={styles.link}>{t('create.open')}</Text>
        </Pressable>
      ) : null}

      <SectionList
        style={styles.flex}
        contentContainerStyle={styles.list}
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={12}
        windowSize={5}
        ListEmptyComponent={<Text style={styles.empty}>{t('empty')}</Text>}
        renderSectionHeader={({ section }) =>
          section.showHeader ? (
            <Text style={[styles.sectionHeader, section.key === 'all' && styles.sectionHeaderSpaced]}>
              {t(section.key === 'recent' ? (replacing ? 'similarSection' : 'recentSection') : replacing ? 'otherSection' : 'allSection')}
            </Text>
          ) : null
        }
        renderItem={({ item }) => (
          <ExerciseRow
            item={item}
            selectedIndex={selected.indexOf(item.id)}
            showCheck={!replacing}
            inWorkout={alreadyInWorkoutIds?.has(item.id) ?? false}
            inWorkoutLabel={t('inWorkout')}
            onPress={() => onToggle(item.id)}
            onShowExercise={onShowExercise ? () => onShowExercise(item.id) : undefined}
            infoLabel={t('info', { name: item.name })}
            muscleLabel={(m) => ((muscleGroups as readonly string[]).includes(m) ? t(`muscle.${m as MuscleGroup}`) : m)}
            styles={styles}
          />
        )}
      />

      {/* A modal over the list, so the search and filters are kept and Android back only closes the form. */}
      {userId ? (
        <Modal visible={creating} animationType="slide" onRequestClose={() => setCreating(false)}>
          <CreateExerciseForm
            db={db}
            createDeps={createDeps}
            userId={userId}
            initialName={query}
            onCreated={(id) => {
              setCreating(false);
              setCreatedCount((n) => n + 1);
              onCreated(id);
            }}
            onCancel={() => setCreating(false)}
          />
        </Modal>
      ) : null}
    </>
  );
}

/** Search the library and pick one or more exercises, in the order they were tapped. */
export function ExercisePickerScreen({ onConfirm, onCancel, ...list }: Props) {
  const { t } = useTranslation('exercises');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [selected, setSelected] = useState<string[]>([]);
  const { replacing } = list;

  const toggle = (id: string) =>
    replacing
      ? onConfirm([id])
      : setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <DismissKeyboard>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={onCancel} hitSlop={12}>
            <Text style={styles.link}>{t('cancel')}</Text>
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>{replacing ? `${t('replaceTitle')}: ${replacing.name}` : t('title')}</Text>
          <View style={styles.headerSpacer} />
        </View>

        <ExercisePickerList
          {...list}
          selected={selected}
          onToggle={toggle}
          onCreated={(id) => onConfirm(replacing ? [id] : [...selected, id])}
        />

        {selected.length > 0 ? (
          <Pressable
            style={({ pressed }) => [styles.addButton, pressed && styles.addButtonPressed]}
            onPress={() => onConfirm(selected)}
          >
            <Text style={styles.addText}>{t('add', { count: selected.length })}</Text>
          </Pressable>
        ) : null}
      </SafeAreaView>
    </DismissKeyboard>
  );
}

/** Replace mode: same primary muscle under «Lignende» (key `recent`), the rest under «Andre» (#28). */
function replaceSections(sorted: ExerciseListItem[], source: ExerciseListItem) {
  const similar = sorted.filter((e) => e.primaryMuscles.some((m) => source.primaryMuscles.includes(m)));
  const others = sorted.filter((e) => !similar.includes(e));
  const out: { key: 'recent' | 'all'; showHeader: boolean; data: ExerciseListItem[] }[] = [];
  if (similar.length > 0) out.push({ key: 'recent', showHeader: true, data: similar });
  if (others.length > 0) out.push({ key: 'all', showHeader: true, data: others });
  return out;
}

type Styles = ReturnType<typeof createStyles>;

function ChipRow<K extends string>({
  allLabel,
  options,
  value,
  onChange,
  styles,
}: {
  allLabel: string;
  options: { key: K; label: string }[];
  value: K | null;
  onChange: (next: K | null) => void;
  styles: Styles;
}) {
  return (
    <View style={styles.chipRow}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardDismissMode="on-drag"
        style={styles.chipScroll}
        contentContainerStyle={styles.chips}
      >
        <Chip label={allLabel} active={value === null} onPress={() => onChange(null)} styles={styles} />
        {options.map((o) => (
          <Chip key={o.key} label={o.label} active={value === o.key} onPress={() => onChange(value === o.key ? null : o.key)} styles={styles} />
        ))}
      </ScrollView>
    </View>
  );
}

function Chip({ label, active, onPress, styles }: { label: string; active: boolean; onPress: () => void; styles: Styles }) {
  return (
    <Pressable style={[styles.chip, active && styles.chipActive]} onPress={onPress}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function ExerciseRow({
  item,
  selectedIndex,
  showCheck,
  inWorkout,
  inWorkoutLabel,
  onPress,
  onShowExercise,
  infoLabel,
  muscleLabel,
  styles,
}: {
  item: ExerciseListItem;
  selectedIndex: number;
  showCheck: boolean;
  inWorkout: boolean;
  inWorkoutLabel: string;
  onPress: () => void;
  onShowExercise?: () => void;
  infoLabel: string;
  muscleLabel: (m: string) => string;
  styles: Styles;
}) {
  const selected = selectedIndex >= 0;
  return (
    <Pressable
      testID={`exercise-row-${item.id}`}
      style={[styles.row, selected && styles.rowSelected]}
      onPress={onPress}
      disabled={inWorkout}
      accessibilityState={{ disabled: inWorkout, selected }}
    >
      <View style={inWorkout && styles.dimmed}>
        <ExerciseArtwork
          hevyTemplateId={item.hevyTemplateId}
          primaryMuscles={item.primaryMuscles}
          secondaryMuscles={item.secondaryMuscles}
          equipment={item.equipment}
          size={48}
        />
      </View>
      <View style={[styles.flex, inWorkout && styles.dimmed]}>
        <Text style={styles.rowTitle}>{item.name}</Text>
        <Text style={styles.rowSub}>{item.primaryMuscles.map(muscleLabel).join(', ')}</Text>
      </View>
      {inWorkout ? (
        <View style={styles.inWorkoutBadge}>
          <Text style={styles.inWorkoutText}>{inWorkoutLabel}</Text>
        </View>
      ) : null}
      {onShowExercise ? (
        <Pressable
          testID={`exercise-info-${item.id}`}
          style={({ pressed }) => [styles.infoButton, pressed && styles.infoButtonPressed]}
          onPress={(event) => {
            event.stopPropagation();
            onShowExercise();
          }}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={infoLabel}
        >
          <Text style={styles.infoIcon}>ⓘ</Text>
        </Pressable>
      ) : null}
      {showCheck && !inWorkout ? (
        <View style={[styles.check, selected && styles.checkOn]}>
          {selected ? <Text style={styles.checkText}>{selectedIndex + 1}</Text> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.screen,
      paddingVertical: 12,
      backgroundColor: colors.surface,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerSpacer: { width: 48 },
    title: { fontSize: 17, fontWeight: '700', color: colors.text },
    link: { color: colors.primary, fontSize: 15, fontWeight: '600' },
    search: {
      marginHorizontal: spacing.screen,
      marginTop: 12,
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      color: colors.text,
      fontSize: 16,
    },
    chipRow: { height: 46, flexShrink: 0, justifyContent: 'center' },
    chipScroll: { flexGrow: 0, flexShrink: 0 },
    chips: { gap: 8, paddingHorizontal: spacing.screen, alignItems: 'center' },
    chip: {
      height: 34,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
      alignItems: 'center',
    },
    chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
    chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
    create: { alignSelf: 'flex-start', marginHorizontal: spacing.screen, paddingVertical: 6 },
    list: { padding: spacing.screen, gap: 8 },
    sectionHeader: {
      fontSize: 13,
      fontWeight: '700',
      color: colors.textMuted,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
      paddingTop: 2,
      paddingBottom: 2,
    },
    sectionHeaderSpaced: {
      marginTop: 12,
    },
    empty: { textAlign: 'center', marginTop: 32, color: colors.textMuted },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 12,
    },
    dimmed: { opacity: 0.5 },
    rowSelected: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
    rowTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
    rowSub: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
    inWorkoutBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: radius.pill,
      backgroundColor: colors.primarySoft,
    },
    inWorkoutText: { fontSize: 11, fontWeight: '700', color: colors.primary },
    infoButton: {
      width: 28,
      height: 28,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 14,
    },
    infoButtonPressed: { backgroundColor: colors.primarySoft },
    infoIcon: { fontSize: 20, fontWeight: '600', color: colors.textMuted },
    check: {
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 2,
      borderColor: colors.border,
      backgroundColor: colors.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    checkText: { color: colors.onPrimary, fontWeight: '700', fontSize: 13 },
    addButton: {
      margin: spacing.screen,
      minHeight: 52,
      padding: 14,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addButtonPressed: { backgroundColor: colors.primaryPressed },
    addText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  });
