import {
  ACCENT_NAMES,
  createPreferencesStore,
  DEFAULT_PREFERENCES,
  type KeyValueStore,
} from '@/lib/preferences';
import { createGatedRestAlarm } from '@/wiring/appRestTimer';
import { resolveTheme } from '@/lib/theme';
import { displayWeightToKg, formatVolume, kgToDisplayWeight } from '@/lib/weight';

jest.mock('@/db', () => ({ db: {} }));
jest.mock('@/i18n', () => ({ default: { t: (k: string) => k }, t: (k: string) => k }));

function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItemSync: (key) => map.get(key) ?? null,
    setItemSync: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('weight unit conversion (#155)', () => {
  test('Given canonical kg weights, when converting to lbs and back, then display rounds cleanly and stored kg stays consistent', () => {
    expect(kgToDisplayWeight(100, 'kg')).toBe(100);
    expect(kgToDisplayWeight(100, 'lbs')).toBe(220.5);

    const backToKg = displayWeightToKg(220.5, 'lbs');
    expect(backToKg).toBeCloseTo(100.017, 2);
    expect(kgToDisplayWeight(backToKg, 'lbs')).toBe(220.5);

    expect(displayWeightToKg(82.5, 'kg')).toBe(82.5);
  });

  test('Given a workout volume in kg, when formatting in kg or lbs, then locale and unit suffix match', () => {
    expect(formatVolume(1000, 'kg', 'en')).toBe('1,000 kg');
    expect(formatVolume(1000, 'lbs', 'en')).toBe('2,204.6 lbs');
  });
});

describe('preferences persistence and theme resolution (#155, #97)', () => {
  test('Given a user chooses dark mode, petrol accent and lbs, when the app restarts, then all choices persist', () => {
    const kv = memoryStore();
    const store1 = createPreferencesStore(kv);
    expect(store1.get()).toEqual(DEFAULT_PREFERENCES);

    store1.set({ themeMode: 'dark', accent: 'petrol', weightUnit: 'lbs', restSoundEnabled: false });

    // Simulate app restart with a fresh store backed by the same KV storage.
    const store2 = createPreferencesStore(kv);
    expect(store2.get()).toMatchObject({
      themeMode: 'dark',
      accent: 'petrol',
      weightUnit: 'lbs',
      restSoundEnabled: false,
    });
  });

  test('Given corrupt or removed preference values (including indigo), when reading preferences, then safe defaults are returned', () => {
    expect(ACCENT_NAMES).not.toContain('indigo');
    const kv = memoryStore({
      'settings.themeMode': 'neon',
      'settings.accent': 'indigo',
      'settings.weightUnit': 'stone',
      'settings.restSoundEnabled': 'maybe',
    });
    expect(createPreferencesStore(kv).get()).toEqual(DEFAULT_PREFERENCES);
  });

  test('Given a new user, then blue is the default accent', () => {
    expect(createPreferencesStore(memoryStore()).get().accent).toBe('blue');
  });

  test('Given emerald was chosen, when the app is updated, then petrol is used', () => {
    expect(createPreferencesStore(memoryStore({ 'settings.accent': 'emerald' })).get().accent).toBe('petrol');
  });

  test('Given restSoundEnabled is false or true, when scheduling a rest alarm, then scheduling is skipped or delegated accordingly', async () => {
    const schedule = jest.fn(async () => 'alarm-1');
    const cancel = jest.fn(async () => undefined);
    let enabled = false;
    const gated = createGatedRestAlarm({ schedule, cancel }, () => enabled);
    const target = new Date('2026-12-10T17:01:30.000Z');

    expect(await gated.schedule(target)).toBeNull();
    expect(schedule).not.toHaveBeenCalled();

    enabled = true;
    expect(await gated.schedule(target)).toBe('alarm-1');
    expect(schedule).toHaveBeenCalledWith(target);

    await gated.cancel('alarm-1');
    expect(cancel).toHaveBeenCalledWith('alarm-1');
  });

  test('Given each accent and light/dark scheme, when resolving theme, then primary and 5-step heatmap scale match', () => {
    for (const accent of ACCENT_NAMES) {
      const light = resolveTheme('light', 'dark', accent);
      const dark = resolveTheme('dark', 'light', accent);
      const sysDark = resolveTheme('system', 'dark', accent);

      expect(light.scheme).toBe('light');
      expect(dark.scheme).toBe('dark');
      expect(sysDark.scheme).toBe('dark');
      expect(light.heatSteps).toHaveLength(5);
      expect(dark.heatSteps).toHaveLength(5);
      expect(light.colors.background).not.toBe(dark.colors.background);
      expect(light.colors.primary).not.toBe('');
      expect(dark.colors.primary).not.toBe('');
    }
  });
});

describe('theme identity (#212)', () => {
  test('Given an unchanged scheme and accent, when the theme is resolved again, then it is the same object', () => {
    expect(resolveTheme('light', null, 'blue')).toBe(resolveTheme('system', 'light', 'blue'));
    expect(resolveTheme('dark', null, 'blue')).not.toBe(resolveTheme('light', null, 'blue'));
    expect(resolveTheme('light', null, 'flame')).not.toBe(resolveTheme('light', null, 'blue'));
  });
});

describe('one tone per screen', () => {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const luminance = (hex: string) => {
    const [r, g, b] = channels(hex).map((c) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };
  const over = (color: string, base: string) => {
    if (!color.startsWith('rgba')) return color;
    const [r, g, b, a] = color.match(/[\d.]+/g)!.map(Number);
    const under = channels(base);
    return `#${[r!, g!, b!].map((c, i) => Math.round(c * a! + under[i]! * (1 - a!)).toString(16).padStart(2, '0')).join('')}`;
  };
  const themes = (['light', 'dark'] as const).flatMap((mode) => ACCENT_NAMES.map((accent) => [mode, accent] as const));

  test('Given each accent, then the whole screen gets a tone of its own in both modes', () => {
    for (const mode of ['light', 'dark'] as const) {
      const grounds = ACCENT_NAMES.map((accent) => resolveTheme(mode, null, accent).colors.background);
      expect(new Set(grounds).size).toBe(ACCENT_NAMES.length);
    }
  });

  test('Given the blue accent, then the ground is blue', () => {
    for (const mode of ['light', 'dark'] as const) {
      const [r, g, b] = channels(resolveTheme(mode, null, 'blue').colors.background);
      expect(b!).toBeGreaterThan(g!);
      expect(g!).toBeGreaterThan(r!);
    }
  });

  test.each(themes)('Given %s mode and the %s accent, then everything that is read has at least 4.5:1 contrast', (mode, accent) => {
    const { colors } = resolveTheme(mode, null, accent);
    const low: string[] = [];
    const reads = (name: string, text: string, base: string, least = 4.5) => {
      const value = contrast(text, base);
      if (value < least) low.push(`${name} ${value.toFixed(2)}`);
    };
    for (const base of ['background', 'surface', 'surfaceMuted', 'neutral', 'primarySoft'] as const) {
      for (const text of ['text', 'textMuted', 'primary', 'onPrimarySoft'] as const) reads(`${text} on ${base}`, colors[text], colors[base]);
    }
    for (const base of ['background', 'surface'] as const) reads(`placeholder on ${base}`, colors.placeholder, colors[base], 3);
    for (const base of ['surface', 'dangerSoft'] as const) reads(`danger on ${base}`, colors.danger, colors[base]);
    reads('neutralText', colors.neutralText, colors.neutral);
    reads('warningText', colors.warningText, colors.warningSoft);
    reads('onPrimary', colors.onPrimary, colors.primary);
    reads('onPrimary pressed', colors.onPrimary, colors.primaryPressed);
    reads('onPrimary on danger', colors.onPrimary, colors.danger);
    reads('onPrimaryMuted', colors.onPrimaryMuted, colors.primary);
    // Rest timer buttons and the PR badge: one layer of fill, two where the progress bar lies under a button.
    const one = over(colors.onPrimaryFill, colors.primary);
    reads('one layer of fill', colors.onPrimary, one);
    reads('two layers of fill', colors.onPrimary, over(colors.onPrimaryFill, one));
    expect(low).toEqual([]);
  });

  test('Given a heatmap, then every step stands out more than the one before', () => {
    for (const [mode, accent] of themes) {
      const { colors, heatSteps } = resolveTheme(mode, null, accent);
      const steps = heatSteps.map((step) => contrast(step, colors.surface));
      expect([...steps].sort((a, b) => a - b)).toEqual(steps);
    }
  });
});
