import { configure, render as rtlRender, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';

import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { resolveTheme } from '@/lib/theme';

import {
  buildExerciseHighlights,
  buildMuscleHeatmap,
  EquipmentIcon,
  customEquipmentTypes,
  equipmentTypes,
  ExerciseArtwork,
  MuscleMap,
  muscleGroups,
  preferredBodySide,
} from '@/modules/exercises';

// The artwork is decorative and hidden from screen readers on purpose; queries must still see it.
configure({ defaultIncludeHiddenElements: true });

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItemSync: (key) => map.get(key) ?? null,
    setItemSync: (key, value) => void map.set(key, value),
  };
}

/** Renders inside the preferences provider so `useTheme()` follows the chosen mode and accent. */
function render(ui: ReactElement, prefs: Record<string, string> = { 'settings.themeMode': 'light', 'settings.accent': 'flame' }) {
  return rtlRender(<PreferencesProvider store={createPreferencesStore(memoryStore(prefs))}>{ui}</PreferencesProvider>);
}

const darkFlame = { 'settings.themeMode': 'dark', 'settings.accent': 'flame' };
const flameLight = resolveTheme('light', null, 'flame');
const flameDark = resolveTheme('dark', null, 'flame');
const emeraldDark = resolveTheme('dark', null, 'emerald');

const argbOf = (hex: string) => (0xff000000 | parseInt(hex.slice(1), 16)) >>> 0;

/** Extracts perceived luminance from a react-native-svg color payload ({ type: 0, payload: ARGB }). */
function payloadLuminance(fill: { payload: number }): number {
  const r = (fill.payload >>> 16) & 0xff;
  const g = (fill.payload >>> 8) & 0xff;
  const b = fill.payload & 0xff;
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

describe('#167 exercise muscle maps and offline SVG artwork', () => {
  it('Given every muscle group in the library, when building highlights, then every anatomical group highlights at least one SVG slug', () => {
    for (const group of muscleGroups) {
      const highlights = buildExerciseHighlights([group]);
      const keys = Object.keys(highlights);
      if (group === 'other') {
        expect(keys).toEqual([]);
      } else {
        expect(keys.length).toBeGreaterThan(0);
      }
    }
  });

  it('Given Bench Press (chest primary, shoulders and triceps secondary), when building highlights, then primary wins over secondary and selects the front silhouette', () => {
    const highlights = buildExerciseHighlights(['chest'], ['shoulders', 'triceps']);

    expect(highlights.chest).toBe(1);
    expect(highlights.deltoids).toBe(0.5);
    expect(highlights.triceps).toBe(0.5);
    expect(preferredBodySide(['chest'], ['shoulders', 'triceps'])).toBe('front');

    // Primary takes precedence even if two Hevy groups share a slug (lats + upper_back).
    const overlap = buildExerciseHighlights(['lats'], ['upper_back']);
    expect(overlap['upper-back']).toBe(1);
  });

  it('Given back-dominant exercises like Lat Pulldown or Tricep Pushdown, when selecting the body side, then it shows the back silhouette', () => {
    expect(preferredBodySide(['lats'], ['biceps'])).toBe('back');
    expect(preferredBodySide(['triceps'], [])).toBe('back');
    expect(preferredBodySide(['hamstrings'], ['glutes', 'lower_back'])).toBe('back');
    expect(preferredBodySide(['quadriceps'], ['glutes'])).toBe('front');
    expect(preferredBodySide([], ['glutes'])).toBe('back');
    expect(preferredBodySide(['other'], [])).toBe('front');
  });

  it('Given normalized heatmap set intensities, when rendered in MuscleMap, then the heat scale is strictly monotonic up to 1.0', async () => {
    const heatmap = buildMuscleHeatmap({
      chest: 1.4,
      lats: 0.3,
      upper_back: 0.8,
      biceps: 0,
      calves: -0.5,
    });
    expect(heatmap.chest).toBe(1);
    expect(heatmap['upper-back']).toBe(0.8);
    expect(heatmap.biceps).toBeUndefined();
    expect(heatmap.calves).toBeUndefined();

    // Render 5 ascending intensities on light mode and verify each step gets deeper/warmer without reversing at 1.0.
    await render(
      <MuscleMap
        intensities={{
          abdominals: 0.1,
          biceps: 0.3,
          forearms: 0.5,
          shoulders: 0.7,
          quadriceps: 0.85,
          chest: 1.0,
        }}
        side="front"
        height={180}
      />,
    );

    const fills = [
      screen.getByTestId('muscle-part-front-abs').props.fill,
      screen.getByTestId('muscle-part-front-biceps').props.fill,
      screen.getByTestId('muscle-part-front-forearm').props.fill,
      screen.getByTestId('muscle-part-front-deltoids').props.fill,
      screen.getByTestId('muscle-part-front-quadriceps').props.fill,
      screen.getByTestId('muscle-part-front-chest').props.fill,
    ];

    const lum = fills.map(payloadLuminance);
    for (let i = 1; i < lum.length; i += 1) {
      expect(lum[i]).toBeLessThanOrEqual(lum[i - 1]!);
    }
    // 0.5 hits the middle heat step and 1.0 the strongest of the chosen accent.
    expect(fills[2]).toEqual({ type: 0, payload: argbOf(flameLight.heatSteps[2]) });
    expect(fills[5]).toEqual({ type: 0, payload: argbOf(flameLight.heatSteps[4]) });
    expect(fills[4]).toEqual(fills[5]);
  });

  it('Given the user picked emerald in dark mode, when ExerciseArtwork and MuscleMap render, then card and muscle colors follow that accent and scheme', async () => {
    await render(
      <ExerciseArtwork hevyTemplateId={null} primaryMuscles={['chest']} secondaryMuscles={['triceps']} equipment="barbell" size={48} />,
      { 'settings.themeMode': 'dark', 'settings.accent': 'emerald' },
    );

    const tileStyle = screen.getByTestId('exercise-artwork').props.style;
    expect(tileStyle).toEqual(
      expect.arrayContaining([expect.objectContaining({ backgroundColor: emeraldDark.colors.mapBackground })]),
    );
    expect(screen.getByTestId('muscle-part-front-chest').props.fill).toEqual({
      type: 0,
      payload: argbOf(emeraldDark.heatSteps[4]),
    });
    expect(screen.getByTestId('muscle-part-front-chest').props.fill).not.toEqual({
      type: 0,
      payload: argbOf(flameDark.heatSteps[4]),
    });
  });

  it('Given decorative artwork, when rendered, then it is hidden from screen readers', async () => {
    await render(
      <ExerciseArtwork hevyTemplateId={null} primaryMuscles={['chest']} equipment="barbell" size={48} />,
    );
    expect(screen.getByTestId('exercise-artwork').props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('Given thumbnail height (<= 64dp), when MuscleMap renders, then it mounts only the body outline and active muscles for smooth Android scrolling', async () => {
    await render(
      <MuscleMap primaryMuscles={['chest']} secondaryMuscles={[]} side="front" height={42} />,
    );

    expect(screen.getByTestId('muscle-outline-front')).toBeTruthy();
    expect(screen.getByTestId('muscle-part-front-chest')).toBeTruthy();
    // Inactive muscles are omitted in thumbnail mode so FlatList doesn't mount dozens of sub-pixel paths per row.
    expect(screen.queryByTestId('muscle-part-front-quadriceps')).toBeNull();
    expect(screen.queryByTestId('muscle-part-front-calves')).toBeNull();
  });

  it('Given full detail height (> 64dp), when MuscleMap renders both sides, then all anatomical parts render with the and secondary accent fills in dark mode', async () => {
    await render(
      <MuscleMap
        primaryMuscles={['chest']}
        secondaryMuscles={['triceps']}
        side="both"
        height={180}
      />,
      darkFlame,
    );

    expect(screen.getByTestId('muscle-map-front')).toBeTruthy();
    expect(screen.getByTestId('muscle-map-back')).toBeTruthy();
    expect(screen.getByTestId('muscle-part-front-chest').props.fill).toEqual({
      type: 0,
      payload: argbOf(flameDark.heatSteps[4]),
    });
    expect(screen.getByTestId('muscle-part-back-triceps').props.fill).toEqual({
      type: 0,
      payload: argbOf(flameDark.heatSteps[2]),
    });
    // Inactive muscles are present in full anatomical detail mode.
    expect(screen.getByTestId('muscle-part-front-quadriceps')).toBeTruthy();
  });

  it('Given an exercise with a bundled WebP illustration, when ExerciseArtwork renders offline, then it displays the bundled image without fallback', async () => {
    await render(
      <ExerciseArtwork
        hevyTemplateId="79D0BB3A"
        primaryMuscles={['chest']}
        secondaryMuscles={['shoulders', 'triceps']}
        equipment="barbell"
        size={48}
      />,
    );

    expect(screen.getByTestId('exercise-artwork')).toBeTruthy();
    expect(screen.getByTestId('exercise-artwork-image')).toBeTruthy();
    expect(screen.queryByTestId('muscle-map-front')).toBeNull();
    expect(screen.queryByTestId('exercise-artwork-equipment-badge')).toBeNull();
  });

  it('Given an aliased exercise variant (Close Grip Lat Pulldown), when ExerciseArtwork renders offline, then it reuses the canonical bundled image', async () => {
    await render(
      <ExerciseArtwork
        hevyTemplateId="4E5257DE"
        primaryMuscles={['lats']}
        secondaryMuscles={['biceps']}
        equipment="machine"
        size={48}
      />,
    );

    expect(screen.getByTestId('exercise-artwork-image')).toBeTruthy();
    expect(screen.queryByTestId('muscle-map-back')).toBeNull();
  });

  it('Given an exercise without a bundled illustration, when ExerciseArtwork renders offline, then it shows the anatomical MuscleMap fallback and equipment icon', async () => {
    await render(
      <ExerciseArtwork
        hevyTemplateId={null}
        primaryMuscles={['lats']}
        secondaryMuscles={['biceps']}
        equipment="machine"
        size={48}
      />,
      darkFlame,
    );

    expect(screen.getByTestId('exercise-artwork')).toBeTruthy();
    expect(screen.getByTestId('muscle-map-back')).toBeTruthy();
    expect(screen.queryByTestId('muscle-map-front')).toBeNull();
    expect(screen.getByTestId('muscle-part-back-upper-back').props.fill).toEqual({
      type: 0,
      payload: argbOf(flameDark.heatSteps[4]),
    });
    expect(screen.getByTestId('exercise-artwork-equipment-badge')).toBeTruthy();
    expect(screen.getByTestId('equipment-icon-machine')).toBeTruthy();
  });

  it.each(['392887AA', 'C6C9B8A0', 'A733CC5B', 'A69FF221', '38FC1AB9', 'DE68C825', '50DFDFAB', 'DDCC3821', '56092DD1', '594450D2'])(
    'Given %s (a new image or alias), when ExerciseArtwork renders offline, then it displays a bundled image',
    async (hevyTemplateId) => {
      await render(
        <ExerciseArtwork hevyTemplateId={hevyTemplateId} primaryMuscles={['chest']} secondaryMuscles={[]} equipment="none" size={48} />,
      );

      expect(screen.getByTestId('exercise-artwork-image')).toBeTruthy();
    },
  );

  it('Given every equipment type in the library plus null and unknown, when EquipmentIcon renders, then each resolves cleanly offline', async () => {
    for (const eq of [...equipmentTypes, ...customEquipmentTypes]) {
      await render(<EquipmentIcon equipment={eq} />);
      expect(screen.getByTestId(`equipment-icon-${eq}`)).toBeTruthy();
    }
    await render(<EquipmentIcon equipment={null} />);
    expect(screen.getByTestId('equipment-icon-none')).toBeTruthy();
    await render(<EquipmentIcon equipment="mystery_gear" />);
    expect(screen.getByTestId('equipment-icon-other')).toBeTruthy();
  });
});
