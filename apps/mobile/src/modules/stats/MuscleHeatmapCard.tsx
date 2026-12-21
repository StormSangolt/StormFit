/** Card with the muscle map colored by how many sets each muscle got. */
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { radius, type ThemeColors, useTheme } from '@/lib/theme';
import { MuscleMap, type MuscleGroup } from '@/modules/exercises';

export type MuscleHeatmapLevels = Readonly<Record<string, 0 | 1 | 2 | 3 | 4>>;

interface Props {
  /** Final heat level per Hevy muscle key (0 = no sets, 4 = most sets). */
  levels: MuscleHeatmapLevels;
  onSelectMuscle?: (muscle: string) => void;
  /** Muscle marked as selected on the map (Hevy muscle key), e.g. the one whose exercises are listed. */
  selectedMuscle?: string | null;
}

/** Muscle heatmap card: front and back body map colored by levels 0–4, with a tap callback per muscle. */
export function MuscleHeatmapCard({ levels, onSelectMuscle, selectedMuscle }: Props) {
  const { t } = useTranslation('stats');
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const intensities = useMemo(() => {
    const next: Partial<Record<MuscleGroup, number>> = {};
    for (const [muscle, level] of Object.entries(levels)) {
      if (level > 0) next[muscle as MuscleGroup] = level / 4;
    }
    return next;
  }, [levels]);
  const hasSets = Object.values(levels).some((level) => level > 0);

  return (
    <View style={styles.card} testID="muscle-heatmap-card">
      <MuscleMap
        intensities={intensities}
        side="both"
        height={190}
        onSelectMuscle={onSelectMuscle}
        selectedMuscle={(selectedMuscle ?? null) as MuscleGroup | null}
        getMuscleLabel={
          onSelectMuscle
            ? (muscle, selected) => {
                const name = t(`muscle.${muscle}`, { ns: 'exercises' });
                return selected ? t('heatmap.selectedMuscle', { muscle: name }) : name;
              }
            : undefined
        }
      />
      {!hasSets ? <Text style={styles.empty}>{t('heatmap.noSets')}</Text> : null}
      <Text style={styles.footnote}>{t('heatmap.footnote')}</Text>
    </View>
  );
}

const createStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    card: {
      padding: 14,
      borderRadius: radius.lg,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 10,
    },
    empty: {
      textAlign: 'center',
      fontSize: 14,
      color: colors.textMuted,
    },
    footnote: {
      textAlign: 'center',
      fontSize: 12,
      lineHeight: 17,
      color: colors.textMuted,
    },
  });
