/** The «Ny øvelse» form inside the exercise picker (#26, #225): name, equipment, what it logs and its muscles. */
import { randomUUID } from 'expo-crypto';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AppDb } from '@/db';
import { exerciseTypes, type ExerciseType } from '@/db/schema';
import { attempt } from '@/lib/result';
import { radius, spacing, type ThemeColors, typography, useTheme } from '@/lib/theme';
import { Button, DismissKeyboard, ListRow, ScreenHeader, SegmentedControl } from '@/lib/ui';

import {
  CUSTOM_EXERCISE_NAME_MAX,
  CUSTOM_EXERCISE_NAME_MIN,
  type CustomExerciseErrorCode,
  EQUIPMENT_OPTIONS,
  MUSCLE_OPTIONS,
} from './customExercise';
import { type CreateExerciseDeps, createCustomExercise } from './customExerciseStorage';
import { EquipmentIcon } from './EquipmentIcon';
import { EXERCISES_ERRORS } from './errors';
import { OptionSheet } from './OptionSheet';
import type { Equipment, MuscleGroup } from './search';

const defaultDeps = { now: () => new Date(), newId: () => randomUUID() };

/** Always shown as tiles; the rest come out with «Flere». */
const COMMON_EQUIPMENT: readonly Equipment[] = ['machine', 'cable', 'barbell', 'dumbbell', 'kettlebell', 'resistance_band', 'none'];
const ALL_EQUIPMENT = [...COMMON_EQUIPMENT, ...EQUIPMENT_OPTIONS.filter((e) => !COMMON_EQUIPMENT.includes(e))];

/** Shown as segments; the rest are behind «Annet». */
const COMMON_TYPES = ['weight_reps', 'reps_only', 'duration'] as const satisfies readonly ExerciseType[];
const OTHER_TYPES = exerciseTypes.filter((type) => !(COMMON_TYPES as readonly string[]).includes(type));

interface Props {
  db: AppDb;
  createDeps?: Omit<CreateExerciseDeps, 'db'>;
  userId: string;
  initialName: string;
  onCreated: (exerciseId: string) => void;
  onCancel: () => void;
}

export function CreateExerciseForm({ db, createDeps = defaultDeps, userId, initialName, onCreated, onCancel }: Props) {
  const { t } = useTranslation('exercises');
  const { t: tCommon } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [name, setName] = useState(initialName);
  const [type, setType] = useState<ExerciseType>('weight_reps');
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [allEquipment, setAllEquipment] = useState(false);
  const [primary, setPrimary] = useState<MuscleGroup | null>(null);
  const [helpers, setHelpers] = useState<readonly MuscleGroup[]>([]);
  const [sheet, setSheet] = useState<'type' | 'primary' | 'helpers' | null>(null);
  const [error, setError] = useState<CustomExerciseErrorCode | string | null>(null);

  const save = () => {
    const saved = attempt(
      () =>
        createCustomExercise({ db, ...createDeps }, userId, {
          name,
          type,
          // Nothing chosen is «Annet»: stored as null it would be listed as bodyweight.
          equipment: equipment ?? 'other',
          primaryMuscle: primary,
          secondaryMuscles: helpers,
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

  const muscles = MUSCLE_OPTIONS.map((key) => ({ key, label: t(`muscle.${key}`) }));
  const isCommonType = (COMMON_TYPES as readonly string[]).includes(type);
  const closeSheet = () => setSheet(null);
  const openSheet = (next: 'type' | 'primary' | 'helpers') => {
    // The keyboard from the name field would cover the sheet.
    Keyboard.dismiss();
    setSheet(next);
  };

  return (
    <DismissKeyboard>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        {/* «Opprett» is at the top, so the keyboard never covers it. */}
        <ScreenHeader
          title={t('create.title')}
          left={<Button label={t('cancel')} variant="text" size="small" onPress={onCancel} />}
          right={<Button label={t('create.save')} size="small" onPress={save} />}
        />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View>
            <View style={styles.nameRow}>
              <View style={styles.nameIcon}>
                <EquipmentIcon equipment={equipment ?? 'other'} size={30} color={colors.primary} />
              </View>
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
            </View>
            {errorText ? (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                {errorText}
              </Text>
            ) : null}
          </View>

          <View style={styles.group}>
            <Text style={styles.label}>{t('create.equipmentLabel')}</Text>
            <View style={styles.tiles}>
              {(allEquipment ? ALL_EQUIPMENT : COMMON_EQUIPMENT).map((key) => (
                <Tile
                  key={key}
                  equipment={key}
                  label={t(`equipment.${key}`)}
                  selected={key === equipment}
                  onPress={() => setEquipment(key === equipment ? null : key)}
                  styles={styles}
                  colors={colors}
                />
              ))}
              {allEquipment ? null : (
                <Tile equipment="other" label={t('create.moreEquipment')} onPress={() => setAllEquipment(true)} styles={styles} colors={colors} />
              )}
            </View>
          </View>

          <View style={styles.group}>
            <Text style={styles.label}>{t('create.typeLabel')}</Text>
            <SegmentedControl
              large
              options={[
                ...COMMON_TYPES.map((value) => ({ value, label: t(`create.type.${value}`) })),
                { value: 'other', label: t('create.typeOther') },
              ]}
              value={isCommonType ? (type as (typeof COMMON_TYPES)[number]) : 'other'}
              onChange={(value) => (value === 'other' ? openSheet('type') : setType(value))}
            />
            {isCommonType ? null : <Text style={styles.typeNote}>{t(`create.type.${type}`)}</Text>}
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
                value={primary ? t(`muscle.${primary}`) : t('create.choose')}
                chevron
                onPress={() => openSheet('primary')}
              />
              <View style={styles.divider} />
              <ListRow
                testID="create-helper-muscles"
                title={t('create.secondaryMuscles')}
                value={helpers.length > 0 ? helpers.map((m) => t(`muscle.${m}`)).join(', ') : t('create.choose')}
                chevron
                onPress={() => openSheet('helpers')}
              />
            </View>
          </View>
        </ScrollView>

        {sheet === 'type' ? (
          <OptionSheet
            title={t('create.typeLabel')}
            options={OTHER_TYPES.map((key) => ({ key, label: t(`create.type.${key}`) }))}
            selected={[type]}
            onPick={(key) => {
              setType(key);
              closeSheet();
            }}
            closeLabel={t('cancel')}
            onClose={closeSheet}
          />
        ) : null}
        {sheet === 'primary' ? (
          <OptionSheet
            title={t('create.primaryMuscle')}
            options={[{ key: 'none' as const, label: t('create.noMuscle') }, ...muscles]}
            selected={[primary ?? 'none']}
            onPick={(key) => {
              setPrimary(key === 'none' ? null : key);
              // One muscle is never both; the main muscle wins.
              setHelpers((prev) => prev.filter((m) => m !== key));
              closeSheet();
            }}
            closeLabel={t('cancel')}
            onClose={closeSheet}
          />
        ) : null}
        {sheet === 'helpers' ? (
          <OptionSheet
            multiple
            title={t('create.secondaryMuscles')}
            options={muscles.filter(({ key }) => key !== primary)}
            selected={helpers}
            onPick={(key) => setHelpers((prev) => (prev.includes(key) ? prev.filter((m) => m !== key) : [...prev, key]))}
            closeLabel={t('create.done')}
            onClose={closeSheet}
          />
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
  onPress,
  styles,
  colors,
}: {
  equipment: Equipment;
  label: string;
  /** Left out for «Flere», which is not a choice itself. */
  selected?: boolean;
  onPress: () => void;
  styles: Styles;
  colors: ThemeColors;
}) {
  return (
    <View style={styles.cell}>
      <Pressable
        style={({ pressed }) => [styles.tile, selected && styles.tileSelected, pressed && styles.pressed]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={selected === undefined ? undefined : { selected }}
      >
        <EquipmentIcon equipment={equipment} size={24} color={selected ? colors.primary : colors.textMuted} />
        <Text style={[styles.tileText, selected && styles.tileTextSelected]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
          {label}
        </Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    body: { paddingHorizontal: spacing.screen, paddingVertical: 14, gap: 26 },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    nameIcon: {
      width: 60,
      height: 60,
      borderRadius: radius.lg,
      backgroundColor: colors.primarySoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    name: {
      ...typography.display,
      flex: 1,
      minWidth: 0,
      minHeight: 52,
      paddingVertical: 4,
      paddingHorizontal: 0,
      borderBottomWidth: 2,
      borderBottomColor: colors.primary,
      color: colors.text,
    },
    nameError: { borderBottomColor: colors.danger },
    error: { ...typography.caption, color: colors.danger, marginTop: 8 },
    group: { gap: 10 },
    label: { ...typography.label, fontWeight: '700', color: colors.text },
    optional: { fontWeight: '400', color: colors.textMuted },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 },
    // Four to a row; the padding makes the space between the tiles.
    cell: { width: '25%', paddingHorizontal: 4 },
    tile: {
      minHeight: 76,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    tileSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    tileText: { ...typography.caption, color: colors.text },
    tileTextSelected: { fontWeight: '500', color: colors.onPrimarySoft },
    typeNote: { ...typography.caption, color: colors.textMuted },
    muscles: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden' },
    divider: { height: 1, marginLeft: spacing.screen, backgroundColor: colors.border },
    pressed: { opacity: 0.6 },
  });
