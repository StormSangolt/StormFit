/** Full page for choosing the main or secondary muscles of an exercise: a body map, and the names of one body part at a time (#225). */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { radius, spacing, TOUCH_TARGET, typography, useTheme } from '@/lib/theme';
import { AppModal, Button, ModalSafeArea, ScreenHeader } from '@/lib/ui';

import { SECONDARY_MUSCLES_MAX } from './customExercise';
import { MuscleMap } from './MuscleMap';
import type { MuscleGroup } from './search';

/** Five or six to a tab, so the tabs look alike; the last two are not muscles. `other` says no more than choosing nothing, so it is left out. */
export const MUSCLE_SECTIONS = [
  { key: 'front', muscles: ['chest', 'shoulders', 'neck', 'biceps', 'triceps', 'forearms'] },
  { key: 'back', muscles: ['upper_back', 'lats', 'traps', 'lower_back', 'abdominals'] },
  { key: 'legs', muscles: ['quadriceps', 'hamstrings', 'glutes', 'calves', 'adductors', 'abductors'] },
  { key: 'general', muscles: ['full_body', 'cardio'] },
] as const satisfies readonly { key: string; muscles: readonly MuscleGroup[] }[];

type Section = (typeof MUSCLE_SECTIONS)[number];
const has = (section: Section, muscle: MuscleGroup) => (section.muscles as readonly MuscleGroup[]).includes(muscle);
const sectionOf = (muscle: MuscleGroup | null | undefined): Section['key'] =>
  (muscle && MUSCLE_SECTIONS.find((section) => has(section, muscle))?.key) || 'front';

const MAP_MIN_HEIGHT = 150;
const MAP_MAX_HEIGHT = 400;
/** Width of the two figures and the space between them, per dp of height. */
const MAP_WIDTH_RATIO = 1.06;
const NAME_GAP = 8;
const NAMES_PER_ROW = 3;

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
  const isFull = target === 'secondary' && secondary.length >= SECONDARY_MUSCLES_MAX;
  // The main muscle is never a secondary muscle too, and a full list takes no more.
  const isLocked = (muscle: MuscleGroup) =>
    target === 'secondary' && (muscle === primary || (isFull && !secondary.includes(muscle)));
  const names: readonly MuscleGroup[] = MUSCLE_SECTIONS.find(({ key }) => key === open)!.muscles;
  const rows = [names.slice(0, NAMES_PER_ROW), names.slice(NAMES_PER_ROW)];

  return (
    <AppModal animationType="slide" onRequestClose={onClose}>
      <ModalSafeArea>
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
              style={[typography.body, styles.chosen, { color: chosen.length > 0 ? colors.text : colors.textMuted }]}
            >
              {chosen.length > 0 ? chosen.map((muscle) => t(`muscle.${muscle}`)).join(', ') : t('create.muscleHint')}
            </Text>
            {target === 'secondary' ? (
              <Text accessibilityLiveRegion="polite" style={[typography.caption, styles.count, { color: colors.textMuted }]}>
                {t(isFull ? 'create.muscleCountFull' : 'create.muscleCount', { count: secondary.length, max: SECONDARY_MUSCLES_MAX })}
              </Text>
            ) : null}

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
              {rows.map((row, i) => (
                <View key={i} style={styles.nameRow}>
                  {row.map((muscle) => {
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
              ))}
            </View>
          </ScrollView>
        </SafeAreaView>
      </ModalSafeArea>
    </AppModal>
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
  count: { paddingHorizontal: spacing.screen, textAlign: 'center' },
  tabBar: { flexGrow: 0, borderBottomWidth: 1 },
  tabs: { flexGrow: 1, justifyContent: 'space-between', gap: 12, paddingHorizontal: spacing.screen },
  tab: { minHeight: TOUCH_TARGET, minWidth: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2 },
  tabText: { fontWeight: '500' },
  // Two rows of a fixed height also when there is one, so changing tab moves nothing and no box is ever larger.
  names: { gap: NAME_GAP, marginTop: 12, paddingHorizontal: spacing.screen - NAME_GAP / 2 },
  nameRow: { minHeight: TOUCH_TARGET, flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start' },
  cell: { width: '33.333%', paddingHorizontal: NAME_GAP / 2 },
  name: { minHeight: TOUCH_TARGET, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderRadius: radius.md },
  nameText: { fontWeight: '500', textAlign: 'center' },
  dimmed: { opacity: 0.4 },
});
