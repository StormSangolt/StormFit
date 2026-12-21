import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { useTheme } from '@/lib/theme';

import {
  type AnatomyPart,
  BODY_BACK_PARTS,
  BODY_FRONT_PARTS,
  BODY_OUTLINE,
  BODY_VIEWBOX,
} from './muscleAnatomy';
import {
  type AnatomyHighlights,
  type BodySide,
  buildExerciseHighlights,
  buildMuscleHeatmap,
  getMusclePalette,
  type MusclePalette,
  muscleForAnatomySlug,
  preferredBodySide,
  resolvePartFill,
} from './muscleMapping';
import type { MuscleGroup } from './search';

export interface MuscleMapProps {
  /** Primary target muscles (strongest heat step of the chosen accent). */
  primaryMuscles?: readonly string[];
  /** Secondary target muscles (middle heat step of the chosen accent). */
  secondaryMuscles?: readonly string[];
  /** Normalized per-muscle intensity map (0..1) for heatmaps. Overrides primary/secondary when provided. */
  intensities?: Partial<Record<MuscleGroup, number>>;
  /** Which silhouette(s) to render. 'auto' picks front or back based on target muscles. */
  side?: BodySide | 'both' | 'auto';
  /** Height of each body figure in dp. Width scales automatically (0.5 aspect ratio per figure). */
  height?: number;
  /** Whether to draw the crisp outer anatomical silhouette outline. */
  showOutline?: boolean;
  /** When set, tapping a muscle calls this with its Hevy muscle group key (e.g. `chest`). */
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  /**
   * Localized accessible label for tappable muscles; defaults to the muscle group key. `selected` is true for
   * `selectedMuscle`, so the label can say so (react-native-svg drops `accessibilityState` on paths).
   */
  getMuscleLabel?: (muscle: MuscleGroup, selected: boolean) => string;
  /** Muscle to mark as selected: primary-color stroke, and `getMuscleLabel` is told it is selected. */
  selectedMuscle?: MuscleGroup | null;
}

const BODY_ASPECT_RATIO = 724 / 1448;
/** Below this height, render only the outer body silhouette + highlighted muscles to keep FlatList smooth. */
const THUMBNAIL_MAX_HEIGHT = 64;

/**
 * Classic anatomical SVG muscle map supporting both exercise highlights (primary/secondary)
 * and continuous heatmaps, in light and dark mode, colored by the accent chosen in the app.
 */
export function MuscleMap({
  primaryMuscles = [],
  secondaryMuscles = [],
  intensities,
  side = 'both',
  height = 160,
  showOutline = true,
  onSelectMuscle,
  getMuscleLabel,
  selectedMuscle,
}: MuscleMapProps) {
  const theme = useTheme();
  const palette = useMemo(() => getMusclePalette(theme), [theme]);

  const highlights = useMemo<AnatomyHighlights>(
    () => (intensities ? buildMuscleHeatmap(intensities) : buildExerciseHighlights(primaryMuscles, secondaryMuscles)),
    [intensities, primaryMuscles, secondaryMuscles],
  );

  const sidesToRender = useMemo<readonly BodySide[]>(() => {
    if (side === 'both') return ['front', 'back'];
    if (side === 'auto') return [preferredBodySide(primaryMuscles, secondaryMuscles)];
    return [side];
  }, [side, primaryMuscles, secondaryMuscles]);

  const figureWidth = Math.round(height * BODY_ASPECT_RATIO);
  const gap = Math.max(4, Math.round(height * 0.06));

  const interactive = Boolean(onSelectMuscle);

  return (
    <View
      style={[styles.row, { gap }]}
      testID="muscle-map"
      accessibilityElementsHidden={!interactive}
      importantForAccessibility={interactive ? 'auto' : 'no-hide-descendants'}
    >
      {sidesToRender.map((bodySide) => (
        <BodyFigure
          key={bodySide}
          side={bodySide}
          width={figureWidth}
          height={height}
          highlights={highlights}
          intensities={intensities}
          palette={palette}
          showOutline={showOutline}
          onSelectMuscle={onSelectMuscle}
          getMuscleLabel={getMuscleLabel}
          selectedMuscle={selectedMuscle ?? null}
        />
      ))}
    </View>
  );
}

interface BodyFigureProps {
  side: BodySide;
  width: number;
  height: number;
  highlights: AnatomyHighlights;
  intensities?: Partial<Record<MuscleGroup, number>>;
  palette: MusclePalette;
  showOutline: boolean;
  onSelectMuscle?: (muscle: MuscleGroup) => void;
  getMuscleLabel?: (muscle: MuscleGroup, selected: boolean) => string;
  selectedMuscle: MuscleGroup | null;
}

function BodyFigure({
  side,
  width,
  height,
  highlights,
  intensities,
  palette,
  showOutline,
  onSelectMuscle,
  getMuscleLabel,
  selectedMuscle,
}: BodyFigureProps) {
  const allParts: readonly AnatomyPart[] = side === 'front' ? BODY_FRONT_PARTS : BODY_BACK_PARTS;
  const isThumbnail = height <= THUMBNAIL_MAX_HEIGHT;
  // At small thumbnail sizes (~20dp wide), inactive muscle seams are sub-pixel; only mount
  // the outer silhouette and highlighted muscles so scrolling 451 rows stays fast on Android.
  const partsToRender = isThumbnail
    ? allParts.filter((part) => (highlights[part.slug] ?? 0) > 0)
    : allParts;

  const outlineStrokeWidth = isThumbnail ? 16 : 6;
  const outlineFill = isThumbnail ? palette.inactiveMuscle : palette.neutralBody;
  const muscleStrokeWidth = isThumbnail ? 0 : 2.5;
  const selectedStrokeWidth = isThumbnail ? 12 : 8;

  return (
    <Svg
      width={width}
      height={height}
      viewBox={BODY_VIEWBOX[side]}
      testID={`muscle-map-${side}`}
      accessible={onSelectMuscle ? undefined : false}
    >
      {showOutline || isThumbnail ? (
        <Path
          d={BODY_OUTLINE[side]}
          fill={outlineFill}
          stroke={showOutline ? palette.outline : 'none'}
          strokeWidth={showOutline ? outlineStrokeWidth : 0}
          strokeLinejoin="round"
          testID={`muscle-outline-${side}`}
        />
      ) : null}
      <G>
        {partsToRender.map((part) => {
          const fill = resolvePartFill(part.slug, highlights[part.slug], palette);
          const muscle =
            onSelectMuscle || selectedMuscle ? muscleForAnatomySlug(part.slug, intensities) : null;
          const onPress = onSelectMuscle && muscle ? () => onSelectMuscle(muscle) : undefined;
          const selected = muscle !== null && muscle === selectedMuscle;
          const a11yLabel = muscle ? (getMuscleLabel ? getMuscleLabel(muscle, selected) : muscle) : undefined;
          const stroke = selected
            ? palette.selectedStroke
            : muscleStrokeWidth > 0
              ? palette.muscleStroke
              : 'none';
          return part.paths.map((d, index) => (
            <Path
              key={`${part.slug}-${index}`}
              d={d}
              fill={fill}
              stroke={stroke}
              strokeWidth={selected ? selectedStrokeWidth : muscleStrokeWidth}
              strokeLinejoin={selected ? 'round' : undefined}
              testID={index === 0 ? `muscle-part-${side}-${part.slug}` : undefined}
              accessible={onPress && index === 0 ? true : undefined}
              accessibilityLabel={onPress && index === 0 ? a11yLabel : undefined}
              onPress={onPress}
            />
          ));
        })}
      </G>
    </Svg>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
