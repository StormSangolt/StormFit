import { render, screen, within } from '@testing-library/react-native';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { defaultNS, resources } from '@/i18n/resources';
import { createPreferencesStore, type KeyValueStore, PreferencesProvider } from '@/lib/preferences';
import { resolveTheme } from '@/lib/theme';
import { MuscleBalanceCard, type MuscleBalanceRatios, type MuscleBalanceValues } from '@/modules/stats';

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

const current: MuscleBalanceValues = {
  chest: 10,
  back: 8,
  legs: 6,
  shoulders: 4,
  arms: 5,
  core: 2,
};
const previous: MuscleBalanceValues = {
  chest: 6,
  back: 5,
  legs: 7,
  shoulders: 3,
  arms: 4,
  core: 1,
};
const ratios: MuscleBalanceRatios = { upperPct: 60, lowerPct: 40, pushPct: 55, pullPct: 45 };
const zeros: MuscleBalanceValues = { chest: 0, back: 0, legs: 0, shoulders: 0, arms: 0, core: 0 };

describe('Muskelbalanse radar-kort (#55 del 2)', () => {
  test('Given current and previous values, when the card renders, then the radar draws the selected period filled in the accent color and the previous period dashed', async () => {
    const flameLight = resolveTheme('light', null, 'flame');
    await renderCard(<MuscleBalanceCard current={current} previous={previous} ratios={ratios} />, {
      'settings.themeMode': 'light',
      'settings.accent': 'flame',
    });

    expect(screen.getByTestId('muscle-balance-radar')).toBeTruthy();
    const currentPolygon = screen.getByTestId('muscle-balance-current');
    const previousPolygon = screen.getByTestId('muscle-balance-previous');

    expect(currentPolygon.props.fill).toEqual({ type: 0, payload: argbOf(flameLight.colors.primary) });
    expect(currentPolygon.props.stroke).toEqual({ type: 0, payload: argbOf(flameLight.colors.primary) });
    expect(previousPolygon.props.strokeDasharray).toEqual(['5', '4']);
    expect(previousPolygon.props.fill).toBeFalsy();

    // Chest holds the largest value (10), so the current top vertex sits on the rim; previous 6/10 sits at 60 %.
    expect(currentPolygon.props.d).toMatch(/^M140 42\b/);
    expect(previousPolygon.props.d).toMatch(/^M140 72\.4\b/);
    for (const path of [currentPolygon.props.d, previousPolygon.props.d]) {
      expect(path).not.toMatch(/NaN|Infinity/);
      expect(path.match(/-?\d+(?:\.\d+)?/g)).toHaveLength(12);
    }
    const labelText = (region: string) =>
      screen.getByTestId(`muscle-balance-label-${region}`).props.children.props.children;
    expect(labelText('chest')).toBe('Bryst');
    expect(labelText('back')).toBe('Rygg');
    expect(labelText('legs')).toBe('Bein');
    expect(labelText('shoulders')).toBe('Skuldre');
    expect(labelText('arms')).toBe('Armer');
    expect(labelText('core')).toBe('Kjerne');
  });

  test('Given upper/lower and push/pull ratios in percent, when the card renders, then two compact lines show the percentage on each side', async () => {
    await renderCard(<MuscleBalanceCard current={current} previous={previous} ratios={ratios} />);

    const upperLower = within(screen.getByTestId('muscle-balance-upper-lower'));
    expect(upperLower.getByText('Overkropp')).toBeTruthy();
    expect(upperLower.getByText('60 %')).toBeTruthy();
    expect(upperLower.getByText('40 %')).toBeTruthy();
    expect(upperLower.getByText('Underkropp')).toBeTruthy();

    const pushPull = within(screen.getByTestId('muscle-balance-push-pull'));
    expect(pushPull.getByText('Press')).toBeTruthy();
    expect(pushPull.getByText('55 %')).toBeTruthy();
    expect(pushPull.getByText('45 %')).toBeTruthy();
    expect(pushPull.getByText('Trekk')).toBeTruthy();
  });

  test('Given only zeros, when the card renders, then the empty state is shown without NaN or errors', async () => {
    await renderCard(
      <MuscleBalanceCard
        current={zeros}
        previous={zeros}
        ratios={{ upperPct: 0, lowerPct: 0, pushPct: 0, pullPct: 0 }}
      />,
    );

    expect(screen.getByTestId('muscle-balance-card')).toBeTruthy();
    expect(screen.getByTestId('muscle-balance-empty').props.children).toBe('Ingen sett i perioden');
    expect(screen.queryByTestId('muscle-balance-radar')).toBeNull();
    expect(screen.queryByTestId('muscle-balance-current')).toBeNull();
    expect(screen.queryByTestId('muscle-balance-previous')).toBeNull();
    expect(screen.queryByTestId('muscle-balance-upper-lower')).toBeNull();
    expect(screen.queryByTestId('muscle-balance-push-pull')).toBeNull();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/NaN|Infinity/);
  });

  test('Given dark mode with another accent, when the card renders, then the radar uses the dark accent colors', async () => {
    const emeraldDark = resolveTheme('dark', null, 'emerald');
    await renderCard(<MuscleBalanceCard current={current} previous={previous} ratios={ratios} />, {
      'settings.themeMode': 'dark',
      'settings.accent': 'emerald',
    });

    const currentPolygon = screen.getByTestId('muscle-balance-current');
    expect(currentPolygon.props.fill).toEqual({ type: 0, payload: argbOf(emeraldDark.colors.primary) });
    expect(currentPolygon.props.stroke).toEqual({ type: 0, payload: argbOf(emeraldDark.colors.primary) });
  });
});
