/** The «Ny øvelse» form inside the exercise picker (#26, #225): name, equipment, what it logs and its muscles. */
import { randomUUID } from 'expo-crypto';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AppDb } from '@/db';
import type { ExerciseType } from '@/db/schema';
import { attempt } from '@/lib/result';
import { radius, spacing, type ThemeColors, typography, useTheme } from '@/lib/theme';
import { Button, DismissKeyboard, ListRow, ScreenHeader } from '@/lib/ui';

import {
  CUSTOM_EXERCISE_NAME_MAX,
  CUSTOM_EXERCISE_NAME_MIN,
  type CustomExerciseErrorCode,
} from './customExercise';
import { type CreateExerciseDeps, createCustomExercise } from './customExerciseStorage';
import { EquipmentIcon } from './EquipmentIcon';
import { EXERCISES_ERRORS } from './errors';
import { MusclePickerPage } from './MusclePickerPage';
import type { Equipment, MuscleGroup } from './search';

const defaultDeps = { now: () => new Date(), newId: () => randomUUID() };

/** All of them, the most used first, so nothing is hidden behind a «more» button. */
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
  'other',
];
export const TYPE_TILES: readonly ExerciseType[] = [
  'weight_reps',
  'reps_only',
  'duration',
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
}

export function CreateExerciseForm({ db, createDeps = defaultDeps, userId, initialName, onCreated, onCancel }: Props) {
  const { t } = useTranslation('exercises');
  const { t: tCommon } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [name, setName] = useState(initialName);
  const [type, setType] = useState<ExerciseType>('weight_reps');
  const [equipment, setEquipment] = useState<Equipment | null>(null);
  const [primary, setPrimary] = useState<MuscleGroup | null>(null);
  const [secondary, setSecondary] = useState<readonly MuscleGroup[]>([]);
  const [musclePage, setMusclePage] = useState<'primary' | 'secondary' | null>(null);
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

  const openMuscles = (target: 'primary' | 'secondary') => {
    // The keyboard from the name field would cover the page.
    Keyboard.dismiss();
    setMusclePage(target);
  };
  const pickMuscle = (muscle: MuscleGroup) => {
    if (musclePage === 'primary') {
      setPrimary(muscle === primary ? null : muscle);
      // One muscle is never both; the main muscle wins.
      setSecondary((prev) => prev.filter((m) => m !== muscle));
    } else {
      setSecondary((prev) => (prev.includes(muscle) ? prev.filter((m) => m !== muscle) : [...prev, muscle]));
    }
  };

  return (
    <DismissKeyboard>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        {/* «Opprett» is at the top, so the keyboard never covers it. */}
        <ScreenHeader
          title={t('create.title')}
          left={<Button label={t('cancel')} variant="text" size="small" onPress={onCancel} />}
          right={<Button label={t('create.save')} variant="text" size="small" onPress={save} />}
        />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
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
              {TYPE_TILES.map((key) => (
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
                onPress={() => openMuscles('primary')}
              />
              <View style={styles.divider} />
              <ListRow
                testID="create-secondary-muscles"
                title={t('create.secondaryMuscles')}
                subtitle={secondary.length > 0 ? secondary.map((m) => t(`muscle.${m}`)).join(', ') : t('create.choose')}
                chevron
                onPress={() => openMuscles('secondary')}
              />
            </View>
          </View>
        </ScrollView>

        {musclePage ? (
          <MusclePickerPage
            target={musclePage}
            primary={primary}
            secondary={secondary}
            onPick={pickMuscle}
            onClose={() => setMusclePage(null)}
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
  testID,
}: {
  /** Shows its icon before the label. */
  equipment?: Equipment;
  label: string;
  selected: boolean;
  onPress: () => void;
  styles: Styles;
  colors: ThemeColors;
  testID: string;
}) {
  return (
    <View style={styles.cell}>
      <Pressable
        style={({ pressed }) => [styles.tile, selected && styles.tileSelected, pressed && styles.pressed]}
        onPress={onPress}
        testID={testID}
        accessibilityRole="button"
        accessibilityState={{ selected }}
      >
        {equipment ? (
          <EquipmentIcon equipment={equipment} size={24} color={selected ? colors.primary : colors.textMuted} />
        ) : null}
        <Text style={[styles.tileText, selected && styles.tileTextSelected]}>{label}</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.surface },
    body: { paddingHorizontal: spacing.screen, paddingVertical: 14, gap: 26 },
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
    group: { gap: 10 },
    label: { ...typography.label, fontWeight: '700', color: colors.text },
    optional: { fontWeight: '400', color: colors.textMuted },
    tiles: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4, rowGap: 8 },
    // Two to a row, so every label fits in the same text size; the padding makes the space between the tiles.
    cell: { width: '50%', paddingHorizontal: 4 },
    tile: {
      flexGrow: 1,
      minHeight: 48,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    tileSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    tileText: { ...typography.label, flex: 1, color: colors.text },
    tileTextSelected: { color: colors.onPrimarySoft },
    muscles: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden' },
    divider: { height: 1, marginLeft: spacing.screen, backgroundColor: colors.border },
    pressed: { opacity: 0.6 },
  });
