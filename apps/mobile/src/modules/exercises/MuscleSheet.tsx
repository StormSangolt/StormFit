/** Bottom sheet for the main or secondary muscles of an exercise: every name at once in two plain columns (#225). */
import { SymbolView } from 'expo-symbols';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { radius, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';

import { BottomSheet } from './BottomSheet';
import type { MuscleGroup } from './search';

/** Left and right column, by body part. `other` says no more than choosing nothing, so it is left out. */
export const MUSCLE_COLUMNS = [
  [
    { key: 'upper', muscles: ['chest', 'shoulders', 'upper_back', 'lats', 'traps', 'neck'] },
    { key: 'arms', muscles: ['biceps', 'triceps', 'forearms'] },
  ],
  [
    { key: 'legs', muscles: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'] },
    { key: 'core', muscles: ['abdominals', 'lower_back'] },
    { key: 'general', muscles: ['full_body', 'cardio'] },
  ],
] as const satisfies readonly (readonly { key: string; muscles: readonly MuscleGroup[] }[])[];

interface Props {
  title: string;
  /** One of the muscles (`radio`) or several of them (`checkbox`). */
  multiple?: boolean;
  selected: readonly MuscleGroup[];
  /** Shown but cannot be chosen: the main muscle is never a secondary muscle too. */
  disabled?: MuscleGroup | null;
  onPick: (muscle: MuscleGroup) => void;
  closeLabel: string;
  onClose: () => void;
}

export function MuscleSheet({ title, multiple = false, selected, disabled = null, onPick, closeLabel, onClose }: Props) {
  const { t } = useTranslation('exercises');
  const { colors } = useTheme();

  return (
    <BottomSheet title={title} closeLabel={closeLabel} onClose={onClose}>
      <View style={styles.columns}>
        {MUSCLE_COLUMNS.map((sections, i) => (
          <View key={i} style={styles.column}>
            {sections.map(({ key, muscles }) => (
              <View key={key}>
                <Text accessibilityRole="header" style={[typography.caption, styles.heading, { color: colors.textMuted }]}>
                  {t(`create.muscleSection.${key}`)}
                </Text>
                {muscles.map((muscle) => {
                  const isSelected = selected.includes(muscle);
                  const isDisabled = muscle === disabled;
                  return (
                    <Pressable
                      key={muscle}
                      testID={`muscle-${muscle}`}
                      accessibilityRole={multiple ? 'checkbox' : 'radio'}
                      accessibilityState={{ checked: isSelected, disabled: isDisabled }}
                      disabled={isDisabled}
                      onPress={() => onPick(muscle)}
                      style={({ pressed }) => [
                        styles.row,
                        isSelected && { backgroundColor: colors.primarySoft },
                        pressed && { backgroundColor: colors.surfaceMuted },
                        isDisabled && styles.dimmed,
                      ]}
                    >
                      <Text style={[typography.body, styles.name, { color: isSelected ? colors.onPrimarySoft : colors.text }]}>
                        {t(`muscle.${muscle}`)}
                      </Text>
                      {isSelected ? (
                        <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} tintColor={colors.onPrimarySoft} size={18} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  // The rows have 12 px inside, so their text lines up with the title.
  columns: { flexDirection: 'row', gap: 8, paddingHorizontal: 4 },
  column: { flex: 1, gap: 8 },
  heading: { fontWeight: '700', paddingHorizontal: 12, paddingBottom: 2 },
  row: {
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: radius.md,
  },
  name: { flex: 1 },
  dimmed: { opacity: 0.4 },
});
