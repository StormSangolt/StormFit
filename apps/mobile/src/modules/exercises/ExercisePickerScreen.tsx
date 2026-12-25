/** The exercise picker: search, muscle and equipment filters, the list and «Ny øvelse». */
import { SymbolView } from 'expo-symbols';
import { memo, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AppDb } from '@/db';
import { radius, spacing, type ThemeColors, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { AppModal, Button, Chip, ClearableTextInput, DismissKeyboard, ListRow, ModalSafeArea, ScreenHeader } from '@/lib/ui';

import { CreateExerciseForm } from './CreateExerciseForm';
import type { CreateExerciseDeps } from './customExerciseStorage';
import { normalizeEquipment } from './EquipmentIcon';
import { ExerciseArtwork } from './ExerciseArtwork';
import { OptionSheet } from './OptionSheet';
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

/** The first row in each filter list: no filter. */
const ALL = 'all';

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
  /** An own exercise was just made with «Ny øvelse» (#26). */
  onCreated: (exerciseId: string) => void;
  /** Clock and ids for «Ny øvelse»; tests pass fixed ones. */
  createDeps?: Omit<CreateExerciseDeps, 'db'>;
  /** Hides the filter buttons to leave room for results; a chosen filter still applies. */
  hideFilters?: boolean;
  /** Top bar above the search, with «+ Ny» in it; without one, «+ Ny» is next to the search field. */
  renderHeader?: (newButton: ReactNode) => ReactNode;
}

interface Props extends Omit<ListProps, 'selected' | 'onToggle' | 'onCreated' | 'renderHeader'> {
  onConfirm: (exerciseIds: string[]) => void;
  onCancel: () => void;
}

/** Search field, filter buttons and the exercise list; also embedded in the new routine editor (#72). */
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
  renderHeader,
}: ListProps) {
  const { t } = useTranslation('exercises');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [openFilter, setOpenFilter] = useState<'muscle' | 'equipment' | null>(null);
  const [creating, setCreating] = useState(false);
  const cancelFormRef = useRef<(() => void) | null>(null);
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

  // The same functions on every render, so choosing one exercise only draws its own row again.
  const handlers = useRef({ onToggle, onShowExercise });
  useEffect(() => {
    handlers.current = { onToggle, onShowExercise };
  });
  const pressRow = useCallback((id: string) => handlers.current.onToggle(id), []);
  const pressInfo = useCallback((id: string) => handlers.current.onShowExercise?.(id), []);

  const typed = query.trim();
  const filtered = muscle !== null || equipment !== null;
  const newButton = userId ? (
    <Button
      label={t('create.open')}
      accessibilityLabel={t('create.openLabel')}
      icon={{ ios: 'plus', android: 'add', web: 'add' }}
      variant="text"
      size="small"
      onPress={() => setCreating(true)}
    />
  ) : null;

  return (
    <>
      {renderHeader?.(newButton)}
      <View style={styles.searchRow}>
        <View style={styles.flex}>
          <ClearableTextInput
            style={styles.search}
            placeholder={t('search')}
            placeholderTextColor={colors.placeholder}
            value={query}
            onChangeText={setQuery}
            autoCorrect={false}
            autoCapitalize="none"
          />
          <View style={styles.searchIcon} pointerEvents="none">
            <SymbolView name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }} tintColor={colors.textMuted} size={20} />
          </View>
        </View>
        {renderHeader ? null : newButton}
      </View>

      {hideFilters ? null : (
        <View style={styles.filters}>
          <Chip
            testID="filter-muscle"
            label={muscle ? t(`muscle.${muscle}`) : t('filter.muscle')}
            accessibilityLabel={muscle ? `${t('filter.muscle')}: ${t(`muscle.${muscle}`)}` : undefined}
            selected={muscle !== null}
            opensMenu
            onPress={() => setOpenFilter('muscle')}
            onClear={() => setMuscle(null)}
            clearLabel={t('filter.clear', { name: muscle ? t(`muscle.${muscle}`) : '' })}
          />
          <Chip
            testID="filter-equipment"
            label={equipment ? t(`equipment.${equipment}`) : t('filter.equipment')}
            accessibilityLabel={equipment ? `${t('filter.equipment')}: ${t(`equipment.${equipment}`)}` : undefined}
            selected={equipment !== null}
            opensMenu
            onPress={() => setOpenFilter('equipment')}
            onClear={() => setEquipment(null)}
            clearLabel={t('filter.clear', { name: equipment ? t(`equipment.${equipment}`) : '' })}
          />
        </View>
      )}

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
        ListEmptyComponent={
          userId && typed ? (
            <View style={styles.noHits}>
              <Text style={styles.noHitsTitle}>{t('noHits.title', { query: typed })}</Text>
              <Text style={styles.noHitsHint}>{t(filtered ? 'noHits.filteredHint' : 'noHits.hint')}</Text>
              <Button
                label={t('noHits.create', { query: typed })}
                onPress={() => setCreating(true)}
                style={styles.noHitsButton}
              />
              {filtered ? (
                <Button
                  label={t('noHits.clearFilters')}
                  variant="text"
                  onPress={() => {
                    setMuscle(null);
                    setEquipment(null);
                  }}
                />
              ) : null}
            </View>
          ) : (
            <Text style={styles.empty}>{t('empty')}</Text>
          )
        }
        renderSectionHeader={({ section }) =>
          section.showHeader ? (
            <Text style={styles.sectionHeader} accessibilityRole="header">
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
            onPress={pressRow}
            onShowExercise={onShowExercise ? pressInfo : undefined}
            infoLabel={t('info', { name: item.name })}
            subtitle={[
              item.primaryMuscles
                .map((m) => ((muscleGroups as readonly string[]).includes(m) ? t(`muscle.${m as MuscleGroup}`) : m))
                .join(', '),
              t(`equipment.${normalizeEquipment(item.equipment)}`),
            ]
              .filter(Boolean)
              .join(' · ')}
            styles={styles}
          />
        )}
      />

      {openFilter === 'muscle' ? (
        <OptionSheet
          title={t('filter.muscle')}
          options={[{ key: ALL, label: t('allMuscles') }, ...muscleGroups.map((key) => ({ key, label: t(`muscle.${key}`) }))]}
          selected={muscle ?? ALL}
          onPick={(key) => {
            setMuscle(key === ALL ? null : key);
            setOpenFilter(null);
          }}
          closeLabel={t('cancel')}
          onClose={() => setOpenFilter(null)}
        />
      ) : null}
      {openFilter === 'equipment' ? (
        <OptionSheet
          title={t('filter.equipment')}
          options={[{ key: ALL, label: t('allEquipment') }, ...equipmentTypes.map((key) => ({ key, label: t(`equipment.${key}`) }))]}
          selected={equipment ?? ALL}
          onPick={(key) => {
            setEquipment(key === ALL ? null : key);
            setOpenFilter(null);
          }}
          closeLabel={t('cancel')}
          onClose={() => setOpenFilter(null)}
        />
      ) : null}

      {/* A modal over the list, so the search and filters are kept and Android back only closes the form. */}
      {userId ? (
        <AppModal testID="create-exercise-modal" visible={creating} animationType="slide" onRequestClose={() => (cancelFormRef.current ?? (() => setCreating(false)))()}>
          <ModalSafeArea>
            <CreateExerciseForm
              db={db}
              createDeps={createDeps}
              userId={userId}
              initialName={typed}
              onCreated={(id) => {
                setCreating(false);
                setCreatedCount((n) => n + 1);
                onCreated(id);
              }}
              onCancel={() => setCreating(false)}
              cancelRef={cancelFormRef}
            />
          </ModalSafeArea>
        </AppModal>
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
        <ExercisePickerList
          {...list}
          renderHeader={(newButton) => (
            <ScreenHeader
              title={replacing ? `${t('replaceTitle')}: ${replacing.name}` : t('title')}
              left={<Button label={t('cancel')} variant="text" size="small" onPress={onCancel} />}
              right={newButton}
            />
          )}
          selected={selected}
          onToggle={toggle}
          onCreated={(id) => onConfirm(replacing ? [id] : [...selected, id])}
        />

        {/* Always there, so the list does not jump when the first exercise is chosen. */}
        {replacing ? null : (
          <View style={styles.bottomBar}>
            <Button
              label={selected.length > 0 ? t('add', { count: selected.length }) : t('addNone')}
              disabled={selected.length === 0}
              onPress={() => onConfirm(selected)}
            />
          </View>
        )}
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

const ExerciseRow = memo(function ExerciseRow({
  item,
  selectedIndex,
  showCheck,
  inWorkout,
  inWorkoutLabel,
  onPress,
  onShowExercise,
  infoLabel,
  subtitle,
  styles,
}: {
  item: ExerciseListItem;
  selectedIndex: number;
  showCheck: boolean;
  inWorkout: boolean;
  inWorkoutLabel: string;
  onPress: (exerciseId: string) => void;
  onShowExercise?: (exerciseId: string) => void;
  infoLabel: string;
  subtitle: string;
  styles: Styles;
}) {
  const { colors } = useTheme();
  const selected = selectedIndex >= 0;
  return (
    <ListRow
      testID={`exercise-row-${item.id}`}
      title={item.name}
      subtitle={subtitle}
      onPress={() => onPress(item.id)}
      disabled={inWorkout}
      selected={selected}
      leading={
        <ExerciseArtwork
          hevyTemplateId={item.hevyTemplateId}
          primaryMuscles={item.primaryMuscles}
          secondaryMuscles={item.secondaryMuscles}
          equipment={item.equipment}
          size={48}
        />
      }
      trailing={
        inWorkout ? (
          <Text style={styles.inWorkoutText}>{inWorkoutLabel}</Text>
        ) : showCheck ? (
          <View style={[styles.check, selected && styles.checkOn]}>
            {selected ? <Text style={styles.checkText}>{selectedIndex + 1}</Text> : null}
          </View>
        ) : null
      }
      accessory={
        onShowExercise ? (
          <Pressable
            testID={`exercise-info-${item.id}`}
            style={({ pressed }) => [styles.infoButton, pressed && styles.infoButtonPressed]}
            onPress={() => onShowExercise(item.id)}
            accessibilityRole="button"
            accessibilityLabel={infoLabel}
          >
            <SymbolView name={{ ios: 'info.circle', android: 'info', web: 'info' }} tintColor={colors.textMuted} size={22} />
          </Pressable>
        ) : undefined
      }
    />
  );
});

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    flex: { flex: 1 },
    searchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, paddingHorizontal: spacing.screen },
    search: {
      ...typography.body,
      minHeight: 48,
      paddingLeft: 44,
      paddingVertical: 10,
      borderRadius: radius.md,
      backgroundColor: colors.surfaceMuted,
      color: colors.text,
    },
    searchIcon: { position: 'absolute', left: 14, top: 0, bottom: 0, justifyContent: 'center' },
    filters: { flexDirection: 'row', gap: 8, paddingHorizontal: spacing.screen, paddingTop: 12, paddingBottom: 4 },
    list: { paddingBottom: spacing.screen },
    sectionHeader: {
      ...typography.caption,
      fontWeight: '700',
      color: colors.textMuted,
      paddingHorizontal: spacing.screen,
      paddingTop: 14,
      paddingBottom: 6,
    },
    empty: { ...typography.body, textAlign: 'center', marginTop: 32, color: colors.textMuted },
    noHits: { alignItems: 'center', gap: 8, paddingTop: 32, paddingHorizontal: 32 },
    noHitsTitle: { ...typography.title, textAlign: 'center', color: colors.text },
    noHitsHint: { ...typography.body, textAlign: 'center', color: colors.textMuted },
    noHitsButton: { marginTop: 14, paddingHorizontal: 24 },
    inWorkoutText: { ...typography.caption, fontWeight: '500', color: colors.textMuted },
    infoButton: {
      width: TOUCH_TARGET,
      height: TOUCH_TARGET,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: radius.pill,
    },
    infoButtonPressed: { backgroundColor: colors.primarySoft },
    check: {
      width: 26,
      height: 26,
      borderRadius: 13,
      borderWidth: 1.5,
      borderColor: colors.placeholder,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
    checkText: { ...typography.caption, fontWeight: '700', color: colors.onPrimary },
    bottomBar: {
      paddingHorizontal: spacing.screen,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      backgroundColor: colors.surface,
    },
  });
