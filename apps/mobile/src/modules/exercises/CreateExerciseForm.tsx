/** The «Ny øvelse» form inside the exercise picker (#26, #225): name, equipment, what it logs and its muscles. */
import { randomUUID } from 'expo-crypto';
import { SymbolView } from 'expo-symbols';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AppDb } from '@/db';
import type { ExerciseType } from '@/db/schema';
import { attempt } from '@/lib/result';
import { radius, spacing, type ThemeColors, typography, useTheme } from '@/lib/theme';
import { Button, ConfirmDialog, DismissKeyboard, ListRow, MODAL_CLOSE_MS, ScreenHeader } from '@/lib/ui';

import {
  CUSTOM_EXERCISE_NAME_MAX,
  CUSTOM_EXERCISE_NAME_MIN,
  type CustomExerciseErrorCode,
  toggleSecondaryMuscle,
} from './customExercise';
import { type CreateExerciseDeps, createCustomExercise } from './customExerciseStorage';
import { EquipmentIcon } from './EquipmentIcon';
import { EXERCISES_ERRORS } from './errors';
import { MusclePickerPage } from './MusclePickerPage';
import { OptionSheet } from './OptionSheet';
import type { Equipment, MuscleGroup } from './search';

const defaultDeps = { now: () => new Date(), newId: () => randomUUID() };

/** Every kind but `other`, which is what is saved when nothing is chosen. */
export const EQUIPMENT_TILES: readonly Equipment[] = [
  'barbell',
  'dumbbell',
  'machine',
  'cable',
  'none',
  'kettlebell',
  'resistance_band',
  'plate',
  'suspension',
];
/** Shown as tiles; the rest are in a sheet behind the last tile, so the page never changes height. */
export const COMMON_TYPES: readonly ExerciseType[] = [
  'weight_reps',
  'reps_only',
  'duration',
];
export const MORE_TYPES: readonly ExerciseType[] = [
  'distance_duration',
  'bodyweight_weighted',
  'bodyweight_assisted',
  'short_distance_weight',
  'steps_duration',
  'floors_duration',
];

interface Props {
  db: AppDb;
  createDeps?: Omit<CreateExerciseDeps, 'db'>;
  userId: string;
  initialName: string;
  onCreated: (exerciseId: string) => void;
  onCancel: () => void;
  /** Gets the form's own «Avbryt», so Android back asks before throwing edits away too (#320). */
  cancelRef?: RefObject<(() => void) | null>;
}

export function CreateExerciseForm({ db, createDeps = defaultDeps, userId, initialName, onCreated, onCancel, cancelRef }: Props) {
  const { t } = useTranslation('exercises');
  const { t: tCommon } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [name, setName] = useState(initialName);
  const [type, setType] = useState<ExerciseType>('weight_reps');
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [primary, setPrimary] = useState<MuscleGroup | null>(null);
  const [secondary, setSecondary] = useState<readonly MuscleGroup[]>([]);
  const [sheet, setSheet] = useState<'type' | 'primary' | 'secondary' | null>(null);
  const [error, setError] = useState<CustomExerciseErrorCode | string | null>(null);

  const [askDiscard, setAskDiscard] = useState(false);
  /** Discarded, and only waiting for the dialog to be gone: nothing can be saved or asked any more. */
  const [leaving, setLeaving] = useState(false);

  const edited =
    name !== initialName || type !== 'weight_reps' || equipment !== null || primary !== null || secondary.length > 0;
  const cancel = () => {
    if (leaving) return;
    if (!edited) return onCancel();
    Keyboard.dismiss();
    setAskDiscard(true);
  };
  useEffect(() => {
    if (cancelRef) cancelRef.current = cancel;
  });

  // iOS closes only the dialog when both modals go at once, and leaves the form as an empty page. So the dialog
  // goes first, and the form when it is gone.
  const discard = () => {
    setAskDiscard(false);
    if (Platform.OS === 'ios') setLeaving(true);
    else onCancel();
  };
  const onLeaveRef = useRef(onCancel);
  useEffect(() => {
    onLeaveRef.current = onCancel;
  });
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => onLeaveRef.current(), MODAL_CLOSE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  const save = () => {
    if (leaving) return;
    const saved = attempt(
      () =>
        createCustomExercise({ db, ...createDeps }, userId, {
          name,
          type,
          // Nothing chosen is «Annet»: stored as null it would be listed as bodyweight.
          equipment: equipment ?? 'other',
          primaryMuscle: primary,
          secondaryMuscles: secondary,
        }),
      EXERCISES_ERRORS.createFailed,
      { flow: 'exercises', operation: 'createCustomExercise' },
    );
    if (!saved.ok) return setError(saved.code);
    onCreated(saved.value);
  };

  const errorText =
    error === null
      ? null
      : error === 'name' || error === 'type' || error === 'duplicate'
        ? t(`create.error.${error}`, { min: CUSTOM_EXERCISE_NAME_MIN, max: CUSTOM_EXERCISE_NAME_MAX })
        : tCommon('error.withCode', { code: error });

  const openSheet = (next: 'type' | 'primary' | 'secondary') => {
    // The keyboard from the name field would cover the sheet.
    Keyboard.dismiss();
    setSheet(next);
  };
  const closeSheet = () => setSheet(null);
  const pickMuscle = (muscle: MuscleGroup) => {
    if (sheet === 'primary') {
      setPrimary(muscle === primary ? null : muscle);
      // One muscle is never both; the main muscle wins.
      setSecondary((prev) => prev.filter((m) => m !== muscle));
    } else {
      setSecondary((prev) => toggleSecondaryMuscle(prev, muscle));
    }
  };
  const isRareType = MORE_TYPES.includes(type);

  return (
    <DismissKeyboard>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        {/* «Opprett» is at the top, so the keyboard never covers it. */}
        <ScreenHeader
          title={t('create.title')}
          left={<Button label={t('cancel')} variant="text" size="small" onPress={cancel} />}
          right={<Button label={t('create.save')} variant="text" size="small" onPress={save} />}
        />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
          <View>
            <TextInput
              style={[styles.name, error !== null && styles.nameError]}
              placeholder={t('create.name')}
              placeholderTextColor={colors.placeholder}
              accessibilityLabel={t('create.name')}
              value={name}
              onChangeText={(next) => {
                setName(next);
                setError(null);
              }}
              maxLength={CUSTOM_EXERCISE_NAME_MAX}
            />
            {errorText ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {errorText}
              </Text>
            ) : null}
          </View>

          <View style={styles.group}>
            <Text style={styles.label}>{t('create.equipmentLabel')}</Text>
            <View style={styles.tiles}>
              {EQUIPMENT_TILES.map((key) => (
                <Tile
                  key={key}
                  testID={`create-equipment-${key}`}
                  equipment={key}
                  label={t(`equipment.${key}`)}
                  selected={key === equipment}
                  onPress={() => setEquipment(key === equipment ? null : key)}
                  styles={styles}
                  colors={colors}
                />
              ))}
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.label}>{t('create.typeLabel')}</Text>
            <View style={styles.tiles}>
              {COMMON_TYPES.map((key) => (
                <Tile
                  key={key}
                  testID={`create-type-${key}`}
                  label={t(`create.type.${key}`)}
                  selected={key === type}
                  onPress={() => setType(key)}
                  styles={styles}
                  colors={colors}
                />
              ))}
              <Tile
                testID="create-type-more"
                label={isRareType ? t(`create.type.${type}`) : t('create.typeOther')}
                selected={isRareType}
                opensList
                onPress={() => openSheet('type')}
                styles={styles}
                colors={colors}
              />
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.label}>
              {t('create.musclesLabel')}
              <Text style={styles.optional}> · {t('create.optional')}</Text>
            </Text>
            <View style={styles.muscles}>
              <ListRow
                testID="create-primary-muscle"
                title={t('create.primaryMuscle')}
                subtitle={primary ? t(`muscle.${primary}`) : t('create.choose')}
                chevron
                onPress={() => openSheet('primary')}
              />
              <View style={styles.divider} />
              <ListRow
                testID="create-secondary-muscles"
                title={t('create.secondaryMuscles')}
                subtitle={secondary.length > 0 ? secondary.map((m) => t(`muscle.${m}`)).join(', ') : t('create.choose')}
                chevron
                onPress={() => openSheet('secondary')}
              />
            </View>
          </View>
        </ScrollView>

        {/* Inside the form's own modal: iOS cannot open a dialog from the screen behind it. */}
        {askDiscard ? (
          <ConfirmDialog
            title={t('create.discardTitle')}
            message={t('create.discardMessage')}
            confirmLabel={t('create.discard')}
            cancelLabel={t('create.keepEditing')}
            destructive
            onConfirm={discard}
            onCancel={() => setAskDiscard(false)}
          />
        ) : null}
        {sheet === 'type' ? (
          <OptionSheet
            title={t('create.typeLabel')}
            options={MORE_TYPES.map((key) => ({ key, label: t(`create.type.${key}`) }))}
            selected={type}
            onPick={(key) => {
              setType(key);
              closeSheet();
            }}
            closeLabel={t('cancel')}
            onClose={closeSheet}
          />
        ) : null}
        {sheet === 'primary' || sheet === 'secondary' ? (
          <MusclePickerPage target={sheet} primary={primary} secondary={secondary} onPick={pickMuscle} onClose={closeSheet} />
        ) : null}
      </SafeAreaView>
    </DismissKeyboard>
  );
}

type Styles = ReturnType<typeof createStyles>;

function Tile({
  equipment,
  label,
  selected,
  opensList = false,
  onPress,
  styles,
  colors,
  testID,
}: {
  /** Shows its icon above the label, three tiles to a row; without it, two to a row. */
  equipment?: Equipment;
  label: string;
  selected: boolean;
  /** Shows an arrow: the tile opens a list. */
  opensList?: boolean;
  onPress: () => void;
  styles: Styles;
  colors: ThemeColors;
  testID: string;
}) {
  return (
    <View style={equipment ? styles.cellThird : styles.cellHalf}>
      <Pressable
        style={({ pressed }) => [styles.tile, equipment && styles.tileWithIcon, selected && styles.tileSelected, pressed && styles.pressed]}
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ selected }}
      >
        {equipment ? (
          <EquipmentIcon equipment={equipment} size={26} color={selected ? colors.primary : colors.textMuted} />
        ) : null}
        <Text style={[styles.tileText, equipment && styles.tileTextWithIcon, selected && styles.tileTextSelected]}>{label}</Text>
        {opensList ? (
          <SymbolView
            name={{ ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }}
            tintColor={selected ? colors.primary : colors.textMuted}
            size={18}
          />
        ) : null}
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    body: { paddingHorizontal: spacing.screen, paddingVertical: 10, gap: 20 },
    name: {
      ...typography.display,
      minHeight: 52,
      paddingVertical: 4,
      paddingHorizontal: 0,
      borderBottomWidth: 2,
      borderBottomColor: colors.primary,
      color: colors.text,
    },
    nameError: { borderBottomColor: colors.danger },
    error: { ...typography.caption, color: colors.danger, marginTop: 8 },
    group: { gap: 8 },
    label: { ...typography.label, fontWeight: '700', color: colors.text },
    optional: { fontWeight: '400', color: colors.textMuted },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 },
    // The padding makes the space between the tiles.
    cellThird: { width: '33.333%', paddingHorizontal: 4 },
    cellHalf: { width: '50%', paddingHorizontal: 4 },
    tile: {
      flexGrow: 1,
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 12,
      // Low enough for two lines inside 48, so a longer label never moves the page.
      paddingVertical: 3,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    tileWithIcon: { minHeight: 68, flexDirection: 'column', justifyContent: 'center', gap: 4, paddingHorizontal: 6 },
    tileSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    tileText: { ...typography.label, flex: 1, color: colors.text },
    tileTextWithIcon: { ...typography.caption, flex: 0, fontWeight: '500', textAlign: 'center' },
    tileTextSelected: { color: colors.onPrimarySoft },
    muscles: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden' },
    divider: { height: 1, marginLeft: spacing.screen, backgroundColor: colors.border },
    pressed: { opacity: 0.6 },
  });
