import { configure, fireEvent, render, screen } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { resolveTheme } from '@/lib/theme';
import { MuscleHeatmapCard } from '@/modules/stats';

// The muscle map is decorative for screen readers by default; queries must still see its parts.
configure({ defaultIncludeHiddenElements: true });

const i18n = createInstance();
void i18n.use(initReactI18next).init({
  resources,
  defaultNS,
  ns: Object.keys(resources.nb),
  lng: 'nb',
  interpolation: { escapeValue: false },
  initAsync: false,
});

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItemSync: (key) => map.get(key) ?? null,
    setItemSync: (key, value) => void map.set(key, value),
  };
}

function renderCard(ui: React.ReactElement, prefs: Record<string, string> = {}) {
  return render(
    <I18nextProvider i18n={i18n}>
      <PreferencesProvider store={createPreferencesStore(memoryStore(prefs))}>{ui}</PreferencesProvider>
    </I18nextProvider>,
  );
}

const argbOf = (hex: string) => (0xff000000 | parseInt(hex.slice(1), 16)) >>> 0;

function expectFill(testId: string, hex: string) {
  expect(screen.getByTestId(testId).props.fill).toEqual({ type: 0, payload: argbOf(hex) });
}

describe('54 muscle heatmap card', () => {
  test('Given heat levels, when the card renders in light mode, then front and back maps show levels 0–4 in the accent colors', async () => {
    const flameLight = resolveTheme('light', null, 'flame');
    await renderCard(
      <MuscleHeatmapCard
        levels={{ chest: 4, biceps: 3, triceps: 2, quadriceps: 1, shoulders: 0 }}
      />,
      { 'settings.themeMode': 'light', 'settings.accent': 'flame' },
    );

    expect(screen.getByTestId('muscle-map-front')).toBeTruthy();
    expect(screen.getByTestId('muscle-map-back')).toBeTruthy();
    expectFill('muscle-part-front-chest', flameLight.heatSteps[4]);
    expectFill('muscle-part-front-biceps', flameLight.heatSteps[3]);
    expectFill('muscle-part-back-triceps', flameLight.heatSteps[2]);
    expectFill('muscle-part-front-quadriceps', flameLight.heatSteps[1]);
    expectFill('muscle-part-front-deltoids', flameLight.colors.mapInactive);
    expect(screen.getByText('Primær = 1 · Sekundær = 0,5 sett (uten oppvarming)')).toBeTruthy();
  });

  test('Given heat levels in dark mode with another accent, when the card renders, then the colors follow the dark accent palette', async () => {
    const emeraldDark = resolveTheme('dark', null, 'emerald');
    await renderCard(<MuscleHeatmapCard levels={{ chest: 4, quadriceps: 1 }} />, {
      'settings.themeMode': 'dark',
      'settings.accent': 'emerald',
    });

    expectFill('muscle-part-front-chest', emeraldDark.heatSteps[4]);
    expectFill('muscle-part-front-quadriceps', emeraldDark.heatSteps[1]);
    expectFill('muscle-part-front-deltoids', emeraldDark.colors.mapInactive);
  });

  test('Given empty levels, when the card renders, then the map has no color and the empty text is shown', async () => {
    const flameLight = resolveTheme('light', null, 'flame');
    await renderCard(<MuscleHeatmapCard levels={{}} />, {
      'settings.themeMode': 'light',
      'settings.accent': 'flame',
    });

    expect(screen.getByTestId('muscle-map-front')).toBeTruthy();
    expect(screen.getByTestId('muscle-map-back')).toBeTruthy();
    expectFill('muscle-part-front-chest', flameLight.colors.mapInactive);
    expect(screen.getByText('Ingen sett i perioden')).toBeTruthy();
  });

  test('Given the card with a select handler, when a muscle is tapped, then onSelectMuscle gets its muscle key', async () => {
    const onSelectMuscle = jest.fn();
    await renderCard(
      <MuscleHeatmapCard levels={{ chest: 4 }} onSelectMuscle={onSelectMuscle} />,
    );

    await fireEvent.press(screen.getByTestId('muscle-part-front-chest'));
    expect(onSelectMuscle).toHaveBeenCalledWith('chest');

    await fireEvent.press(screen.getByTestId('muscle-part-back-triceps'));
    expect(onSelectMuscle).toHaveBeenCalledWith('triceps');

    // Interactive map must remain exposed to screen readers with localized labels.
    expect(screen.getByTestId('muscle-map').props.accessibilityElementsHidden).toBe(false);
    expect(screen.getByTestId('muscle-map').props.importantForAccessibility).toBe('auto');
    expect(screen.getByTestId('muscle-part-front-chest').props.accessible).toBe(true);
    expect(screen.getByTestId('muscle-part-front-chest').props.accessibilityLabel).toBe('Bryst');
  });

  test('Given a shared anatomy slug where the second muscle is trained, when tapped, then onSelectMuscle receives the active muscle', async () => {
    const onSelectMuscle = jest.fn();
    await renderCard(
      <MuscleHeatmapCard levels={{ upper_back: 4, lats: 0, abductors: 3, glutes: 0 }} onSelectMuscle={onSelectMuscle} />,
    );

    await fireEvent.press(screen.getByTestId('muscle-part-back-upper-back'));
    expect(onSelectMuscle).toHaveBeenCalledWith('upper_back');

    await fireEvent.press(screen.getByTestId('muscle-part-back-gluteal'));
    expect(onSelectMuscle).toHaveBeenCalledWith('abductors');
  });

  test('Given a selected muscle, when the card renders, then that muscle gets a primary-color stroke and is read out as selected (#113)', async () => {
    const flameLight = resolveTheme('light', null, 'flame');
    await renderCard(
      <MuscleHeatmapCard levels={{ chest: 4, biceps: 2 }} onSelectMuscle={jest.fn()} selectedMuscle="chest" />,
      { 'settings.themeMode': 'light', 'settings.accent': 'flame' },
    );

    const chest = screen.getByTestId('muscle-part-front-chest');
    expect(chest.props.stroke).toEqual({ type: 0, payload: argbOf(flameLight.colors.primary) });
    expect(chest.props.accessibilityLabel).toBe('Bryst, valgt');
    const biceps = screen.getByTestId('muscle-part-front-biceps');
    expect(biceps.props.stroke).toEqual({ type: 0, payload: argbOf(flameLight.colors.mapStroke) });
    expect(biceps.props.accessibilityLabel).toBe('Biceps');
  });

  test('Given no selected muscle, when the card renders, then no muscle is marked and strokes stay unchanged (#113)', async () => {
    const flameLight = resolveTheme('light', null, 'flame');
    await renderCard(<MuscleHeatmapCard levels={{ chest: 4 }} onSelectMuscle={jest.fn()} />, {
      'settings.themeMode': 'light',
      'settings.accent': 'flame',
    });

    const chest = screen.getByTestId('muscle-part-front-chest');
    expect(chest.props.stroke).toEqual({ type: 0, payload: argbOf(flameLight.colors.mapStroke) });
    expect(chest.props.accessibilityLabel).toBe('Bryst');
  });
});
