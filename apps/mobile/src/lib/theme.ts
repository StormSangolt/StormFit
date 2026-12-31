import { useColorScheme } from 'react-native';

import { fonts } from './fonts';
import { type AccentName, type ThemeMode, usePreferences } from './preferences';

export type ResolvedScheme = 'light' | 'dark';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  placeholder: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  /** Text and icons on `primarySoft`, dark enough to read in light mode and light enough in dark mode. */
  onPrimarySoft: string;
  onPrimary: string;
  success: string;
  successSoft: string;
  danger: string;
  dangerSoft: string;
  warningSoft: string;
  warningBorder: string;
  warningText: string;
  neutral: string;
  neutralText: string;
  backdrop: string;
  overlayTint: string;
  /** Drawn on top of `primary` (progress fill, subtle buttons, dividers, clock text). The fill darkens in light mode and lightens in dark mode, so the text on it stays readable. */
  onPrimaryFill: string;
  onPrimaryDivider: string;
  onPrimaryMuted: string;
  shadow: string;
  /** Surface and anatomy tokens for muscle maps and activity heatmaps. */
  mapBackground: string;
  mapOutline: string;
  mapInactive: string;
  mapNeutral: string;
  mapStroke: string;
}

export type HeatSteps = readonly [string, string, string, string, string];

export interface AppTheme {
  scheme: ResolvedScheme;
  accent: AccentName;
  colors: ThemeColors;
  /** Five-step heatmap intensity scale from lowest (>0) to highest (1.0), mixed from the accent's tone. */
  heatSteps: HeatSteps;
}

/** Swatch preview colors shown in Settings for each accent. */
export const ACCENT_SWATCHES: Record<AccentName, string> = {
  blue: '#0062E6',
  petrol: '#00697A',
  flame: '#D9481E',
  plum: '#97226B',
};

/**
 * Every accent paints the whole screen in one tone, like a weather warning: a ground, an ink to write with and one
 * strong color for what can be pressed. All other colors are mixed from these, so they always belong together.
 */
interface Tone {
  ground: string;
  ink: string;
  strong: string;
  onStrong: string;
  danger: string;
}

const TONES: Record<ResolvedScheme, Record<AccentName, Tone>> = {
  light: {
    blue: { ground: '#A9C8DF', ink: '#08233A', strong: '#0A4775', onStrong: '#F0F8FF', danger: '#A8102C' },
    petrol: { ground: '#BBD9D6', ink: '#06282C', strong: '#07545F', onStrong: '#EEFBFB', danger: '#A8102C' },
    flame: { ground: '#E5764B', ink: '#240700', strong: '#430F00', onStrong: '#FFEBE2', danger: '#7D001D' },
    plum: { ground: '#DDB4CC', ink: '#2C0720', strong: '#6E1450', onStrong: '#FFF0F8', danger: '#98101F' },
  },
  dark: {
    blue: { ground: '#0A1B2A', ink: '#D5E7F6', strong: '#80BFEC', onStrong: '#06192A', danger: '#FF8A7A' },
    petrol: { ground: '#08201F', ink: '#D2EDEA', strong: '#6FD3CC', onStrong: '#04201F', danger: '#FF8A7A' },
    flame: { ground: '#29110A', ink: '#FBE2D9', strong: '#FF8B61', onStrong: '#2A0C02', danger: '#FFD0C6' },
    plum: { ground: '#220D1B', ink: '#F8DFEE', strong: '#F59ACB', onStrong: '#2C0720', danger: '#FFB09E' },
  },
};

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `share` of the way from one color to another. */
export function mix(from: string, to: string, share: number): string {
  const target = channels(to);
  return `#${channels(from)
    .map((c, i) => Math.round(c + (target[i]! - c) * share).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

const alpha = (hex: string, opacity: number) => `rgba(${channels(hex).join(', ')}, ${opacity})`;

function paint(tone: Tone, scheme: ResolvedScheme): { colors: ThemeColors; heatSteps: HeatSteps } {
  const light = scheme === 'light';
  const { ground, ink, strong, onStrong, danger } = tone;
  const surface = light ? mix(ground, '#FFFFFF', 0.46) : mix(ground, ink, 0.08);
  const surfaceMuted = light ? mix(ground, '#FFFFFF', 0.24) : mix(ground, ink, 0.14);
  const soft = mix(surface, strong, light ? 0.14 : 0.13);
  const heat = (share: number) => mix(surface, strong, share);
  return {
    colors: {
      background: ground,
      surface,
      surfaceMuted,
      border: mix(surface, ink, 0.12),
      text: ink,
      textMuted: mix(ground, ink, light ? 0.88 : 0.77),
      placeholder: mix(ground, ink, light ? 0.72 : 0.56),
      primary: strong,
      primaryPressed: light ? mix(strong, '#000000', 0.25) : mix(strong, ground, 0.2),
      primarySoft: soft,
      onPrimarySoft: light ? mix(strong, '#000000', 0.1) : strong,
      onPrimary: onStrong,
      // A finished set is filled with the same strong color as everything the user has decided.
      success: strong,
      successSoft: soft,
      danger,
      dangerSoft: mix(surface, danger, 0.12),
      warningSoft: mix(surface, light ? '#F0A030' : '#F59E0B', light ? 0.5 : 0.22),
      warningBorder: light ? '#8A5200' : '#F5B13B',
      warningText: light ? '#4F2F00' : '#FCD98A',
      neutral: mix(surface, ink, 0.08),
      neutralText: mix(ground, ink, light ? 0.88 : 0.77),
      backdrop: alpha(light ? ink : '#000000', light ? 0.46 : 0.65),
      overlayTint: alpha(ground, 0.88),
      onPrimaryFill: light ? 'rgba(0, 0, 0, 0.2)' : 'rgba(255, 255, 255, 0.2)',
      onPrimaryDivider: alpha(onStrong, 0.35),
      onPrimaryMuted: mix(strong, onStrong, 0.88),
      shadow: '#000000',
      mapBackground: surfaceMuted,
      mapOutline: mix(surface, ink, 0.55),
      mapInactive: mix(surface, ink, 0.26),
      mapNeutral: mix(surface, ink, 0.16),
      mapStroke: surfaceMuted,
    },
    heatSteps: [heat(0.24), heat(0.42), heat(0.6), heat(0.8), strong],
  };
}

export function resolveScheme(mode: ThemeMode, systemScheme: string | null | undefined): ResolvedScheme {
  if (mode === 'light' || mode === 'dark') return mode;
  return systemScheme === 'dark' ? 'dark' : 'light';
}

const themeCache = new Map<string, AppTheme>();

/**
 * Pure theme resolver: maps mode, OS color scheme and accent into full semantic color tokens.
 * The same scheme and accent always give the same object, so `useMemo(..., [colors])` holds (#212).
 */
export function resolveTheme(
  mode: ThemeMode,
  systemScheme: string | null | undefined,
  accent: AccentName,
): AppTheme {
  const scheme = resolveScheme(mode, systemScheme);
  const key = `${scheme}:${accent}`;
  const cached = themeCache.get(key);
  if (cached) return cached;
  const theme: AppTheme = { scheme, accent, ...paint(TONES[scheme][accent], scheme) };
  themeCache.set(key, theme);
  return theme;
}

/** Active theme hook reacting live to theme mode, OS dark mode and accent changes. */
export function useTheme(): AppTheme {
  const { preferences } = usePreferences();
  const systemScheme = useColorScheme();
  return resolveTheme(preferences.themeMode, systemScheme, preferences.accent);
}

export const spacing = {
  screen: 18,
  section: 20,
  card: 16,
  compact: 8,
} as const;

export const radius = {
  sm: 12,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

/** The app's text sizes (#224). Color is not included; add `colors.text` or `colors.textMuted`. */
export const typography = {
  /** Name of a main page, at the top of it. */
  hero: { fontSize: 40, fontWeight: '700', letterSpacing: -1.5 },
  /** Large input, such as the name of a new exercise. */
  display: { fontSize: 24, fontWeight: '700' },
  /** Heading inside a screen, such as an empty state. */
  title: { fontSize: 20, fontWeight: '700' },
  /** Name of the screen, in the top bar. */
  heading: { fontSize: 17, fontWeight: '700', fontFamily: fonts.wide, letterSpacing: -0.3 },
  /** Row titles, running text, inputs and large buttons. */
  body: { fontSize: 16, fontWeight: '400' },
  /** Chips, small buttons and field labels. */
  label: { fontSize: 15, fontWeight: '500' },
  /** Second line of a row, section headings and notes. */
  caption: { fontSize: 14, fontWeight: '400' },
} as const satisfies Record<string, { fontSize: number; fontWeight: '400' | '500' | '700'; fontFamily?: string; letterSpacing?: number }>;

/** Smallest height and width of anything that can be pressed. */
export const TOUCH_TARGET = 44;
