import { Image } from 'expo-image';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/lib/theme';

import { EquipmentIcon } from './EquipmentIcon';
import { getExerciseImage } from './exerciseImages';
import { MuscleMap } from './MuscleMap';
import { getMusclePalette } from './muscleMapping';

export interface ExerciseArtworkProps {
  /** Hevy template ID used to look up a bundled offline illustration when available. */
  hevyTemplateId?: string | null;
  primaryMuscles: readonly string[];
  secondaryMuscles?: readonly string[];
  equipment?: string | null;
  /** Square tile size in dp. */
  size?: number;
  /** Shows a subtle corner equipment icon on the anatomical fallback tile. */
  showEquipmentBadge?: boolean;
}

/**
 * Unified offline-first artwork tile for an exercise:
 * renders a bundled exercise illustration when available, and otherwise renders
 * the classic anatomical MuscleMap (auto-oriented to front/back) with an equipment badge.
 */
export function ExerciseArtwork({
  hevyTemplateId,
  primaryMuscles,
  secondaryMuscles = [],
  equipment,
  size = 48,
  showEquipmentBadge = size >= 40,
}: ExerciseArtworkProps) {
  const theme = useTheme();
  const palette = useMemo(() => getMusclePalette(theme), [theme]);
  const bundledImage = getExerciseImage(hevyTemplateId);

  const borderRadius = Math.max(8, Math.round(size * 0.22));
  const badgeSize = Math.max(18, Math.round(size * 0.4));
  const iconSize = Math.max(11, Math.round(badgeSize * 0.65));

  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: palette.cardBackground,
          borderColor: palette.cardBorder,
        },
      ]}
      testID="exercise-artwork"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {bundledImage ? (
        <Image
          source={bundledImage}
          style={styles.image}
          contentFit="contain"
          testID="exercise-artwork-image"
        />
      ) : (
        <MuscleMap
          primaryMuscles={primaryMuscles}
          secondaryMuscles={secondaryMuscles}
          side="auto"
          height={Math.round(size * 0.86)}
        />
      )}

      {!bundledImage && showEquipmentBadge ? (
        <View
          style={[
            styles.badge,
            {
              width: badgeSize,
              height: badgeSize,
              borderRadius: Math.round(badgeSize / 2),
              backgroundColor: palette.badgeBackground,
              borderColor: palette.badgeBorder,
            },
          ]}
          testID="exercise-artwork-equipment-badge"
        >
          <EquipmentIcon equipment={equipment} size={iconSize} color={palette.badgeIcon} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    overflow: 'visible',
  },
  image: {
    width: '92%',
    height: '92%',
  },
  badge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
