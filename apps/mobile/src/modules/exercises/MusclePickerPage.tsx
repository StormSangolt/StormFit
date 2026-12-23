/** Full page for choosing the main or secondary muscles of an exercise: a body map, and the names of one body part at a time (#225). */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { Button, ScreenHeader } from '@/lib/ui';

import { MuscleMap } from './MuscleMap';
import type { MuscleGroup } from './search';

/** At most six each, so the names never need more than two rows. `other` says no more than choosing nothing, so it is left out. */
export const MUSCLE_SECTIONS = [
  { key: 'upper', muscles: ['chest', 'shoulders', 'neck', 'upper_back', 'lats', 'traps'] },
  { key: 'arms', muscles: ['biceps', 'triceps', 'forearms'] },
  { key: 'core', muscles: ['abdominals', 'lower_back'] },
  { key: 'legs', muscles: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'] },
  { key: 'general', muscles: ['full_body', 'cardio'] },
] as const satisfies readonly { key: string; muscles: readonly MuscleGroup[] }[];

type Section = (typeof MUSCLE_SECTIONS)[number];
const has = (section: Section, muscle: MuscleGroup) => (section.muscles as readonly MuscleGroup[]).includes(muscle);
const sectionOf = (muscle: MuscleGroup | null | undefined): Section['key'] =>
  (muscle && MUSCLE_SECTIONS.find((section) => has(section, muscle))?.key) || 'upper';

const MAP_MIN_HEIGHT = 150;
const MAP_MAX_HEIGHT = 400;
/** Width of the two figures and the space between them, per dp of height. */
const MAP_WIDTH_RATIO = 1.06;
const NAME_GAP = 8;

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
  const chosen = target === 'primary' ? (primary ? [primary] : []) : secondary;
  const [open, setOpen] = useState<Section['key']>(() => sectionOf(chosen[0] ?? primary));
  // The main muscle is never a secondary muscle too.
  const isLocked = (muscle: MuscleGroup) => target === 'secondary' && muscle === primary;
  const section = MUSCLE_SECTIONS.find(({ key }) => key === open)!;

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
            onLayout={({ nativeEvent: { layout } }) => {
              const fits = Math.min(MAP_MAX_HEIGHT, layout.height, (layout.width - 2 * spacing.screen) / MAP_WIDTH_RATIO);
              setMapHeight(Math.floor(Math.max(MAP_MIN_HEIGHT, fits)));
            }}
          >
            <View style={styles.mapFill}>
              <MuscleMap
                primaryMuscles={primary ? [primary] : []}
                secondaryMuscles={secondary}
                height={mapHeight}
                onSelectMuscle={(muscle) => {
                  setOpen(sectionOf(muscle));
                  if (!isLocked(muscle)) onPick(muscle);
                }}
                getMuscleLabel={(muscle) => t(`muscle.${muscle}`)}
              />
            </View>
          </View>

          <Text
            testID="chosen-muscles"
            accessibilityLiveRegion="polite"
            numberOfLines={2}
            style={[typography.body, styles.chosen, { color: chosen.length > 0 ? colors.text : colors.textMuted }]}
          >
            {chosen.length > 0 ? chosen.map((muscle) => t(`muscle.${muscle}`)).join(', ') : t('create.muscleHint')}
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={[styles.tabBar, { borderBottomColor: colors.border }]}
            contentContainerStyle={styles.tabs}
          >
            {MUSCLE_SECTIONS.map((tab) => {
              const selected = tab.key === open;
              const marked = chosen.some((muscle) => has(tab, muscle));
              return (
                <Pressable
                  key={tab.key}
                  testID={`muscle-tab-${tab.key}`}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  onPress={() => setOpen(tab.key)}
                  style={[styles.tab, { borderBottomColor: selected ? colors.primary : 'transparent' }]}
                >
                  <Text style={[typography.label, styles.tabText, { color: selected || marked ? colors.primary : colors.textMuted }]}>
                    {t(`create.muscleSection.${tab.key}`)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <View style={styles.names}>
            {section.muscles.map((muscle) => {
              const selected = chosen.includes(muscle);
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
                      { backgroundColor: selected ? colors.primary : colors.surfaceMuted },
                      (pressed || disabled) && styles.dimmed,
                    ]}
                  >
                    <Text style={[typography.caption, styles.nameText, { color: selected ? colors.onPrimary : colors.text }]}>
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
  body: { flexGrow: 1, paddingBottom: 12 },
  map: { flexGrow: 1, flexBasis: MAP_MIN_HEIGHT },
  // Outside the layout, so the map's own height never changes the height it is given.
  mapFill: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  // Room for two lines always, so a second line does not move the map.
  chosen: { minHeight: 48, marginTop: 8, paddingHorizontal: spacing.screen, textAlign: 'center', textAlignVertical: 'center' },
  tabBar: { flexGrow: 0, borderBottomWidth: 1 },
  tabs: { flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: spacing.screen },
  tab: { minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2 },
  tabText: { fontWeight: '500' },
  // The height of two rows also when there is one, so changing tab moves nothing.
  names: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'flex-start',
    rowGap: NAME_GAP,
    minHeight: 2 * TOUCH_TARGET + NAME_GAP,
    marginTop: 12,
    paddingHorizontal: spacing.screen - NAME_GAP / 2,
  },
  cell: { width: '33.333%', paddingHorizontal: NAME_GAP / 2 },
  name: { flexGrow: 1, minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderRadius: radius.md },
  nameText: { fontWeight: '500', textAlign: 'center' },
  dimmed: { opacity: 0.4 },
});
