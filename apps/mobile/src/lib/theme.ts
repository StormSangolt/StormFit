import { useColorScheme } from 'react-native';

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
  /** White-based overlays drawn on top of `primary` (progress fill, subtle buttons, dividers, clock text). */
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
  /** Five-step heatmap intensity scale from lowest (>0) to highest (1.0), driven by accent & scheme. */
  heatSteps: HeatSteps;
}

interface AccentTokens {
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  heatSteps: HeatSteps;
}

/** Swatch preview colors shown in Settings for each accent. */
export const ACCENT_SWATCHES: Record<AccentName, string> = {
  blue: '#2468C9',
  emerald: '#0F766E',
  flame: '#D9481E',
};

const ACCENTS: Record<ResolvedScheme, Record<AccentName, AccentTokens>> = {
  light: {
    blue: {
      primary: '#2468C9',
      primaryPressed: '#1E56A8',
      primarySoft: '#E2EDFB',
      onPrimary: '#FFFFFF',
      heatSteps: ['#CFE2FC', '#99C2F8', '#5B9BF0', '#2F78DF', '#1D56B3'],
    },
    emerald: {
      primary: '#0F766E',
      primaryPressed: '#115E59',
      primarySoft: '#DEF4F1',
      onPrimary: '#FFFFFF',
      heatSteps: ['#C2EFE9', '#82DDD1', '#3FC4B4', '#149A8E', '#0D6E66'],
    },
    flame: {
      primary: '#D9481E',
      primaryPressed: '#B83A16',
      primarySoft: '#FDECE6',
      onPrimary: '#FFFFFF',
      heatSteps: ['#FFE0B8', '#FFBD73', '#FF9A3C', '#FF7335', '#FF4D2E'],
    },
  },
  dark: {
    blue: {
      primary: '#5B9BFF',
      primaryPressed: '#3F84F0',
      primarySoft: 'rgba(91, 155, 255, 0.16)',
      onPrimary: '#0B1628',
      heatSteps: ['#244678', '#2E62AD', '#4182DB', '#5B9BFF', '#8ABAFF'],
    },
    emerald: {
      primary: '#2DD4BF',
      primaryPressed: '#14B8A6',
      primarySoft: 'rgba(45, 212, 191, 0.15)',
      onPrimary: '#082926',
      heatSteps: ['#17524D', '#1D7870', '#23A69A', '#2DD4BF', '#6EEBD9'],
    },
    flame: {
      primary: '#FF6B45',
      primaryPressed: '#FF4D2E',
      primarySoft: 'rgba(255, 107, 69, 0.16)',
      onPrimary: '#FFFFFF',
      heatSteps: ['#A84E24', '#D96E2B', '#FF9A3C', '#FF7335', '#FF4D2E'],
    },
  },
};

const BASE_PALETTES: Record<ResolvedScheme, Omit<ThemeColors, 'primary' | 'primaryPressed' | 'primarySoft' | 'onPrimarySoft' | 'onPrimary'>> = {
  light: {
    background: '#F2F6FB',
    surface: '#FFFFFF',
    surfaceMuted: '#E7F0FC',
    border: '#DCE5EF',
    text: '#19273A',
    textMuted: '#56657A',
    placeholder: '#6E7D91',
    success: '#2E855B',
    successSoft: '#E5F3EB',
    danger: '#B42318',
    dangerSoft: '#FDECEA',
    warningSoft: '#FFF4E5',
    warningBorder: '#F0A030',
    warningText: '#7A4D00',
    neutral: '#E8EDF3',
    neutralText: '#66758A',
    backdrop: 'rgba(25, 39, 58, 0.42)',
    overlayTint: 'rgba(242, 246, 251, 0.88)',
    onPrimaryFill: 'rgba(255, 255, 255, 0.18)',
    onPrimaryDivider: 'rgba(255, 255, 255, 0.4)',
    onPrimaryMuted: 'rgba(255, 255, 255, 0.85)',
    shadow: '#000000',
    mapBackground: '#F7F8FA',
    mapOutline: '#7C8B9E',
    mapInactive: '#C9D2DC',
    mapNeutral: '#E2E8F0',
    mapStroke: '#F7F8FA',
  },
  dark: {
    background: '#0F1216',
    surface: '#181B20',
    surfaceMuted: '#222730',
    border: '#2A303A',
    text: '#F1F5F9',
    textMuted: '#94A3B8',
    placeholder: '#7A889B',
    success: '#4ADE80',
    successSoft: 'rgba(74, 222, 128, 0.14)',
    danger: '#F87171',
    dangerSoft: 'rgba(248, 113, 113, 0.14)',
    warningSoft: 'rgba(245, 158, 11, 0.16)',
    warningBorder: '#F59E0B',
    warningText: '#FCD34D',
    neutral: '#262C36',
    neutralText: '#CBD5E1',
    backdrop: 'rgba(0, 0, 0, 0.65)',
    overlayTint: 'rgba(15, 18, 22, 0.86)',
    onPrimaryFill: 'rgba(255, 255, 255, 0.18)',
    onPrimaryDivider: 'rgba(255, 255, 255, 0.4)',
    onPrimaryMuted: 'rgba(255, 255, 255, 0.85)',
    shadow: '#000000',
    // Elevated contrast so muscle silhouettes remain crisp in dark mode.
    mapBackground: '#151920',
    mapOutline: '#708096',
    mapInactive: '#4A5568',
    mapNeutral: '#5B677B',
    mapStroke: '#11141A',
  },
};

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
  const accentTokens = ACCENTS[scheme][accent];
  const theme: AppTheme = {
    scheme,
    accent,
    colors: {
      ...BASE_PALETTES[scheme],
      primary: accentTokens.primary,
      primaryPressed: accentTokens.primaryPressed,
      primarySoft: accentTokens.primarySoft,
      onPrimarySoft: scheme === 'light' ? accentTokens.primaryPressed : accentTokens.primary,
      onPrimary: accentTokens.onPrimary,
    },
    heatSteps: accentTokens.heatSteps,
  };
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
  sm: 10,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

/** The app's text sizes (#224). Color is not included; add `colors.text` or `colors.textMuted`. */
export const typography = {
  /** Large input, such as the name of a new exercise. */
  display: { fontSize: 24, fontWeight: '700' },
  /** Heading inside a screen, such as an empty state. */
  title: { fontSize: 20, fontWeight: '700' },
  /** Name of the screen, in the top bar. */
  heading: { fontSize: 17, fontWeight: '700' },
  /** Row titles, running text, inputs and large buttons. */
  body: { fontSize: 16, fontWeight: '400' },
  /** Chips, small buttons and field labels. */
  label: { fontSize: 15, fontWeight: '500' },
  /** Second line of a row, section headings and notes. */
  caption: { fontSize: 14, fontWeight: '400' },
} as const satisfies Record<string, { fontSize: number; fontWeight: '400' | '500' | '700' }>;

/** Smallest height and width of anything that can be pressed. */
export const TOUCH_TARGET = 44;
