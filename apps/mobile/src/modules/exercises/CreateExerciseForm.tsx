/** The «Opprett øvelse» form inside the exercise picker (#26): name, type, equipment and primary muscle. */
import { randomUUID } from 'expo-crypto';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { AppDb } from '@/db';
import { exerciseTypes, type ExerciseType } from '@/db/schema';
import { attempt } from '@/lib/result';
import { radius, spacing, type ThemeColors, useTheme } from '@/lib/theme';
import { ClearableTextInput, DismissKeyboard } from '@/lib/ui';

import {
  CUSTOM_EXERCISE_NAME_MAX,
  CUSTOM_EXERCISE_NAME_MIN,
  type CustomExerciseEquipment,
  type CustomExerciseErrorCode,
  EQUIPMENT_OPTIONS,
  MUSCLE_OPTIONS,
} from './customExercise';
import { type CreateExerciseDeps, createCustomExercise } from './customExerciseStorage';
import { EXERCISES_ERRORS } from './errors';
import type { MuscleGroup } from './search';

const defaultDeps = { now: () => new Date(), newId: () => randomUUID() };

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
  const [equipment, setEquipment] = useState<CustomExerciseEquipment | null>(null);
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [error, setError] = useState<CustomExerciseErrorCode | string | null>(null);

  const save = () => {
    const saved = attempt(
      () =>
        createCustomExercise({ db, ...createDeps }, userId, { name, type, equipment, primaryMuscle: muscle }),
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

  const chips = <K extends string>(
    title: string,
    options: readonly K[],
    value: K | null,
    label: (key: K) => string,
    onPick: (key: K) => void,
  ) => (
    <View style={styles.group}>
      <Text style={styles.label}>{title}</Text>
      <View style={styles.chips}>
        {options.map((key) => (
          <Pressable
            key={key}
            style={[styles.chip, value === key && styles.chipActive]}
            onPress={() => onPick(key)}
            accessibilityRole="button"
            accessibilityState={{ selected: value === key }}
          >
            <Text style={[styles.chipText, value === key && styles.chipTextActive]}>{label(key)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <DismissKeyboard>
      <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable onPress={onCancel} hitSlop={12}>
            <Text style={styles.link}>{t('cancel')}</Text>
          </Pressable>
          <Text style={styles.title}>{t('create.title')}</Text>
          <View style={styles.headerSpacer} />
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <ClearableTextInput
            style={styles.input}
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
          {errorText ? <Text style={styles.error}>{errorText}</Text> : null}
          {chips(t('create.typeLabel'), exerciseTypes, type, (k) => t(`create.type.${k}`), setType)}
          {chips(t('create.equipmentLabel'), EQUIPMENT_OPTIONS, equipment, (k) => t(`equipment.${k}`), (k) =>
            setEquipment(k === equipment ? null : k),
          )}
          {chips(t('create.muscleLabel'), MUSCLE_OPTIONS, muscle, (k) => t(`muscle.${k}`), (k) =>
            setMuscle(k === muscle ? null : k),
          )}
        </ScrollView>
        <Pressable style={({ pressed }) => [styles.save, pressed && styles.savePressed]} onPress={save}>
          <Text style={styles.saveText}>{t('create.save')}</Text>
        </Pressable>
      </SafeAreaView>
    </DismissKeyboard>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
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
    body: { padding: spacing.screen, gap: 16 },
    input: {
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: radius.md,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      color: colors.text,
      fontSize: 16,
    },
    error: { color: colors.danger, fontSize: 13 },
    group: { gap: 8 },
    label: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: {
      minHeight: 34,
      paddingHorizontal: 12,
      borderRadius: radius.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: 'center',
    },
    chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    chipText: { fontSize: 13, fontWeight: '600', color: colors.text },
    chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
    save: {
      margin: spacing.screen,
      minHeight: 52,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    savePressed: { backgroundColor: colors.primaryPressed },
    saveText: { color: colors.onPrimary, fontSize: 16, fontWeight: '700' },
  });
