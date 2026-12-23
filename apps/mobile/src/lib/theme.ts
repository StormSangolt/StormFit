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
  /** Overlays drawn on top of `primary` (progress fill, subtle buttons, dividers, clock text). White, except a darkening fill where text on a white one is unreadable. */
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
  /** Only where the white default is unreadable on `primary`. */
  onPrimaryMuted?: string;
  /** Only where text on the white default is unreadable. */
  onPrimaryFill?: string;
  heatSteps: HeatSteps;
}

/** Swatch preview colors shown in Settings for each accent. */
export const ACCENT_SWATCHES: Record<AccentName, string> = {
  blue: '#0062E6',
  petrol: '#00697A',
  flame: '#D9481E',
  plum: '#97226B',
};

const ACCENTS: Record<ResolvedScheme, Record<AccentName, AccentTokens>> = {
  light: {
    blue: {
      primary: '#0062E6',
      primaryPressed: '#004DB8',
      primarySoft: '#E3EFFF',
      onPrimary: '#FFFFFF',
      heatSteps: ['#CFE2FC', '#99C2F8', '#5B9BF0', '#1F78EA', '#0055C8'],
    },
    petrol: {
      primary: '#00697A',
      primaryPressed: '#00535F',
      primarySoft: '#DCEFF2',
      onPrimary: '#FFFFFF',
      onPrimaryFill: 'rgba(0, 0, 0, 0.18)',
      heatSteps: ['#C4E9EF', '#86D0DC', '#42AFC0', '#108A9C', '#00697A'],
    },
    flame: {
      primary: '#D9481E',
      primaryPressed: '#B83A16',
      primarySoft: '#FDECE6',
      onPrimary: '#FFFFFF',
      heatSteps: ['#FFE0B8', '#FFBD73', '#FF9A3C', '#FF7335', '#FF4D2E'],
    },
    plum: {
      primary: '#97226B',
      primaryPressed: '#781A55',
      primarySoft: '#F8E3F0',
      onPrimary: '#FFFFFF',
      onPrimaryFill: 'rgba(0, 0, 0, 0.18)',
      heatSteps: ['#F5D3E8', '#E9A3CE', '#D66BAE', '#B8408C', '#97226B'],
    },
  },
  dark: {
    blue: {
      primary: '#4C9DFF',
      primaryPressed: '#2F87F0',
      primarySoft: 'rgba(76, 157, 255, 0.20)',
      onPrimary: '#00142E',
      heatSteps: ['#1F4578', '#2763AD', '#3882DB', '#4C9DFF', '#85BCFF'],
    },
    petrol: {
      primary: '#3CC8D9',
      primaryPressed: '#23AFC0',
      primarySoft: 'rgba(60, 200, 217, 0.16)',
      onPrimary: '#00282E',
      onPrimaryMuted: '#00282E',
      heatSteps: ['#12525C', '#187785', '#249FAF', '#3CC8D9', '#8AE3EE'],
    },
    flame: {
      primary: '#FF6B45',
      primaryPressed: '#FF4D2E',
      primarySoft: 'rgba(255, 107, 69, 0.16)',
      onPrimary: '#FFFFFF',
      heatSteps: ['#A84E24', '#D96E2B', '#FF9A3C', '#FF7335', '#FF4D2E'],
    },
    plum: {
      primary: '#FF7DC2',
      primaryPressed: '#F25FAE',
      primarySoft: 'rgba(255, 125, 194, 0.16)',
      onPrimary: '#38001F',
      onPrimaryMuted: '#38001F',
      heatSteps: ['#5E1F45', '#8C2F66', '#C4488E', '#FF7DC2', '#FFB0DA'],
    },
  },
};

/** Neutral greys in light mode and pure black in dark mode, so the accent is the only color that means «press here» (#229). */
const BASE_PALETTES: Record<ResolvedScheme, Omit<ThemeColors, 'primary' | 'primaryPressed' | 'primarySoft' | 'onPrimarySoft' | 'onPrimary'>> = {
  light: {
    background: '#F4F5F6',
    surface: '#FFFFFF',
    surfaceMuted: '#ECEEF0',
    border: '#DFE2E6',
    text: '#15181C',
    textMuted: '#5A616B',
    placeholder: '#6D747E',
    success: '#2E855B',
    successSoft: '#E5F3EB',
    danger: '#B42318',
    dangerSoft: '#FDECEA',
    warningSoft: '#FFF4E5',
    warningBorder: '#F0A030',
    warningText: '#7A4D00',
    neutral: '#E9EBEE',
    neutralText: '#5A616B',
    backdrop: 'rgba(21, 24, 28, 0.42)',
    overlayTint: 'rgba(244, 245, 246, 0.88)',
    onPrimaryFill: 'rgba(255, 255, 255, 0.18)',
    onPrimaryDivider: 'rgba(255, 255, 255, 0.4)',
    onPrimaryMuted: 'rgba(255, 255, 255, 0.85)',
    shadow: '#000000',
    mapBackground: '#F4F5F6',
    mapOutline: '#7C8B9E',
    mapInactive: '#C9D2DC',
    mapNeutral: '#E2E8F0',
    mapStroke: '#F4F5F6',
  },
  dark: {
    background: '#000000',
    surface: '#0B0C0E',
    surfaceMuted: '#1A1C20',
    border: '#26292E',
    text: '#FFFFFF',
    textMuted: '#A0A6B0',
    placeholder: '#828893',
    success: '#4ADE80',
    successSoft: 'rgba(74, 222, 128, 0.14)',
    danger: '#F87171',
    dangerSoft: 'rgba(248, 113, 113, 0.14)',
    warningSoft: 'rgba(245, 158, 11, 0.16)',
    warningBorder: '#F59E0B',
    warningText: '#FCD34D',
    neutral: '#1C1F23',
    neutralText: '#C9CED6',
    backdrop: 'rgba(0, 0, 0, 0.65)',
    overlayTint: 'rgba(0, 0, 0, 0.86)',
    onPrimaryFill: 'rgba(255, 255, 255, 0.18)',
    onPrimaryDivider: 'rgba(255, 255, 255, 0.4)',
    onPrimaryMuted: 'rgba(255, 255, 255, 0.85)',
    shadow: '#000000',
    // Elevated contrast so muscle silhouettes remain crisp in dark mode.
    mapBackground: '#101215',
    mapOutline: '#708096',
    mapInactive: '#4A5568',
    mapNeutral: '#5B677B',
    mapStroke: '#101215',
  },
};

/** Faintly tinted light background of the accents that have one (#234). */
const LIGHT_BACKGROUNDS: Partial<Record<AccentName, string>> = {
  petrol: '#F0F6F7',
  plum: '#F9F3F7',
};

function basePalette(scheme: ResolvedScheme, accent: AccentName) {
  const base = BASE_PALETTES[scheme];
  const tint = scheme === 'light' ? LIGHT_BACKGROUNDS[accent] : undefined;
  if (!tint) return base;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16));
  return { ...base, background: tint, mapBackground: tint, mapStroke: tint, overlayTint: `rgba(${r}, ${g}, ${b}, 0.88)` };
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
  const accentTokens = ACCENTS[scheme][accent];
  const theme: AppTheme = {
    scheme,
    accent,
    colors: {
      ...basePalette(scheme, accent),
      primary: accentTokens.primary,
      primaryPressed: accentTokens.primaryPressed,
      primarySoft: accentTokens.primarySoft,
      onPrimarySoft: scheme === 'light' ? accentTokens.primaryPressed : accentTokens.primary,
      onPrimary: accentTokens.onPrimary,
      onPrimaryMuted: accentTokens.onPrimaryMuted ?? BASE_PALETTES[scheme].onPrimaryMuted,
      onPrimaryFill: accentTokens.onPrimaryFill ?? BASE_PALETTES[scheme].onPrimaryFill,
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
