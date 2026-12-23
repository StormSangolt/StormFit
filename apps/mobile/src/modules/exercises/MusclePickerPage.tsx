/** Full page for choosing the main or secondary muscles of an exercise: a body map on top, grouped names below (#225). */
import { useTranslation } from 'react-i18next';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { spacing, typography, useTheme } from '@/lib/theme';
import { Button, Chip, ScreenHeader } from '@/lib/ui';

import { MuscleMap } from './MuscleMap';
import type { MuscleGroup } from './search';

/** Every muscle group once, by body part. The last ones are not on the map. */
export const MUSCLE_SECTIONS = [
  { key: 'upper', muscles: ['chest', 'shoulders', 'lats', 'upper_back', 'traps', 'neck'] },
  { key: 'arms', muscles: ['biceps', 'triceps', 'forearms'] },
  { key: 'core', muscles: ['abdominals', 'lower_back'] },
  { key: 'legs', muscles: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'abductors', 'adductors'] },
  { key: 'rest', muscles: ['full_body', 'cardio', 'other'] },
] as const satisfies readonly { key: string; muscles: readonly MuscleGroup[] }[];

const MAP_HEIGHT = 230;

interface Props {
  /** Which of the two the page changes; the map always shows both. */
  target: 'primary' | 'secondary';
  primary: MuscleGroup | null;
  secondary: readonly MuscleGroup[];
  /** A muscle was pressed, on the map or by name; the form decides what that changes. */
  onPick: (muscle: MuscleGroup) => void;
  onClose: () => void;
}

export function MusclePickerPage({ target, primary, secondary, onPick, onClose }: Props) {
  const { t } = useTranslation('exercises');
  const { colors } = useTheme();
  const isSelected = (muscle: MuscleGroup) => (target === 'primary' ? muscle === primary : secondary.includes(muscle));
  // The main muscle is never a secondary muscle too.
  const isLocked = (muscle: MuscleGroup) => target === 'secondary' && muscle === primary;

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.screen, { backgroundColor: colors.surface }]} edges={['top', 'bottom']}>
        <ScreenHeader
          title={t(target === 'primary' ? 'create.primaryMuscle' : 'create.secondaryMuscles')}
          right={<Button label={t('create.done')} variant="text" size="small" onPress={onClose} />}
        />
        <View style={[styles.map, { borderBottomColor: colors.border }]}>
          <MuscleMap
            primaryMuscles={primary ? [primary] : []}
            secondaryMuscles={secondary}
            height={MAP_HEIGHT}
            onSelectMuscle={(muscle) => {
              if (!isLocked(muscle)) onPick(muscle);
            }}
            getMuscleLabel={(muscle) => t(`muscle.${muscle}`)}
          />
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          {MUSCLE_SECTIONS.map(({ key, muscles }) => (
            <View key={key} style={styles.section}>
              <Text accessibilityRole="header" style={[typography.caption, { color: colors.textMuted }]}>
                {t(`create.muscleSection.${key}`)}
              </Text>
              <View style={styles.chips}>
                {muscles
                  .filter((muscle) => !isLocked(muscle))
                  .map((muscle) => (
                    <Chip
                      key={muscle}
                      testID={`muscle-${muscle}`}
                      label={t(`muscle.${muscle}`)}
                      selected={isSelected(muscle)}
                      onPress={() => onPick(muscle)}
                    />
                  ))}
              </View>
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  map: { paddingTop: 4, paddingBottom: 14, borderBottomWidth: 1 },
  body: { paddingHorizontal: spacing.screen, paddingVertical: 16, gap: 18 },
  section: { gap: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
