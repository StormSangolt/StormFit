/** Full page for choosing the main or secondary muscles of an exercise: a body map on top, every name below, without scrolling (#225). */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { Button, ScreenHeader } from '@/lib/ui';

import { MuscleMap } from './MuscleMap';
import type { MuscleGroup } from './search';

/** Three to a row, so each row is one part of the body. `other` says no more than choosing nothing, so it is left out. */
export const MUSCLE_TILES: readonly MuscleGroup[] = [
  ...(['chest', 'shoulders', 'upper_back'] as const),
  ...(['lats', 'traps', 'neck'] as const),
  ...(['biceps', 'triceps', 'forearms'] as const),
  ...(['abdominals', 'lower_back', 'glutes'] as const),
  ...(['quadriceps', 'hamstrings', 'calves'] as const),
  ...(['abductors', 'adductors', 'full_body'] as const),
  'cardio',
];

/** The map takes the height the names leave; both figures side by side fit a narrow phone at the largest. */
const MAP_MIN_HEIGHT = 150;
const MAP_MAX_HEIGHT = 300;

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
  const [mapHeight, setMapHeight] = useState(MAP_MIN_HEIGHT);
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
        <ScrollView contentContainerStyle={styles.body}>
          <View
            style={styles.map}
            onLayout={({ nativeEvent }) =>
              setMapHeight(Math.round(Math.min(MAP_MAX_HEIGHT, Math.max(MAP_MIN_HEIGHT, nativeEvent.layout.height))))
            }
          >
            <View style={styles.mapFill}>
              <MuscleMap
                primaryMuscles={primary ? [primary] : []}
                secondaryMuscles={secondary}
                height={mapHeight}
                onSelectMuscle={(muscle) => {
                  if (!isLocked(muscle)) onPick(muscle);
                }}
                getMuscleLabel={(muscle) => t(`muscle.${muscle}`)}
              />
            </View>
          </View>
          <View style={styles.names}>
            {MUSCLE_TILES.map((muscle) => {
              const selected = isSelected(muscle);
              const disabled = isLocked(muscle);
              return (
                <View key={muscle} style={styles.cell}>
                  <Pressable
                    testID={`muscle-${muscle}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected, disabled }}
                    disabled={disabled}
                    onPress={() => onPick(muscle)}
                    style={({ pressed }) => [
                      styles.name,
                      selected
                        ? { backgroundColor: colors.primarySoft, borderColor: colors.primary }
                        : { backgroundColor: colors.surface, borderColor: colors.border },
                      (pressed || disabled) && styles.dimmed,
                    ]}
                  >
                    <Text style={[typography.caption, styles.nameText, { color: selected ? colors.onPrimarySoft : colors.text }]}>
                      {t(`muscle.${muscle}`)}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { flexGrow: 1, paddingBottom: 8 },
  map: { flexGrow: 1, flexBasis: MAP_MIN_HEIGHT, marginBottom: 12 },
  // Outside the layout, so the map's own height never changes the height it is given.
  mapFill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  names: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 6, paddingHorizontal: spacing.screen - 3 },
  cell: { width: '33.333%', paddingHorizontal: 3 },
  name: {
    flexGrow: 1,
    minHeight: TOUCH_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  nameText: { fontWeight: '500', textAlign: 'center' },
  dimmed: { opacity: 0.4 },
});
