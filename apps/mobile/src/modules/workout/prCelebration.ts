/** Pure animation timings, deterministic confetti specs and theme palette for the PR celebration (#144). */
import type { HeatSteps, ResolvedScheme, ThemeColors } from '@/lib/theme';

/** Spring entrance settles in ~400 ms; calm exit starts this many ms before unmount. */
export const PR_ENTER_MS = 400;
export const PR_EXIT_MS = 320;
export const PR_GLINT_DELAY_MS = 140;
export const PR_GLINT_DURATION_MS = 480;
export const PR_CONFETTI_DELAY_MS = 60;
export const PR_CONFETTI_DURATION_MS = 1150;

export type ConfettiShape = 'strip' | 'square' | 'dot';

export interface ConfettiPieceSpec {
  id: number;
  /** Horizontal travel from the trophy center at burst peak (dp). */
  dx: number;
  /** Initial upward/outward travel from the trophy center (dp, negative = up). */
  dy: number;
  /** Downward fall added over the flight (dp, positive = down). */
  fallY: number;
  /** Total rotation over the flight (degrees). */
  rotateDeg: number;
  /** Piece dimensions (dp). */
  width: number;
  height: number;
  shape: ConfettiShape;
  /** Index into `palette.confetti`. */
  colorIndex: number;
  /** Normalized start delay within [0, 0.14] of the confetti timeline. */
  delayRatio: number;
}

/** 14 deterministic confetti pieces that shoot out from the trophy icon and fall. */
export const CONFETTI_PIECES: readonly ConfettiPieceSpec[] = [
  { id: 0, dx: -52, dy: -46, fallY: 68, rotateDeg: -260, width: 7, height: 3.5, shape: 'strip', colorIndex: 0, delayRatio: 0.0 },
  { id: 1, dx: -36, dy: -62, fallY: 82, rotateDeg: 210, width: 5, height: 5, shape: 'square', colorIndex: 1, delayRatio: 0.02 },
  { id: 2, dx: -18, dy: -70, fallY: 88, rotateDeg: -190, width: 8, height: 3.5, shape: 'strip', colorIndex: 2, delayRatio: 0.01 },
  { id: 3, dx: 2, dy: -74, fallY: 92, rotateDeg: 240, width: 5, height: 5, shape: 'dot', colorIndex: 3, delayRatio: 0.03 },
  { id: 4, dx: 22, dy: -68, fallY: 86, rotateDeg: -230, width: 7, height: 3.5, shape: 'strip', colorIndex: 0, delayRatio: 0.0 },
  { id: 5, dx: 44, dy: -56, fallY: 78, rotateDeg: 270, width: 5, height: 5, shape: 'square', colorIndex: 1, delayRatio: 0.04 },
  { id: 6, dx: 64, dy: -42, fallY: 70, rotateDeg: -210, width: 8, height: 3.5, shape: 'strip', colorIndex: 2, delayRatio: 0.02 },
  { id: 7, dx: 76, dy: -20, fallY: 62, rotateDeg: 185, width: 4.5, height: 4.5, shape: 'dot', colorIndex: 3, delayRatio: 0.05 },
  { id: 8, dx: -62, dy: -22, fallY: 58, rotateDeg: 220, width: 4.5, height: 4.5, shape: 'dot', colorIndex: 2, delayRatio: 0.04 },
  { id: 9, dx: -44, dy: -8, fallY: 54, rotateDeg: -175, width: 7, height: 3.5, shape: 'strip', colorIndex: 3, delayRatio: 0.06 },
  { id: 10, dx: 54, dy: -6, fallY: 56, rotateDeg: 250, width: 7, height: 3.5, shape: 'strip', colorIndex: 0, delayRatio: 0.05 },
  { id: 11, dx: -24, dy: -40, fallY: 76, rotateDeg: 195, width: 5, height: 5, shape: 'square', colorIndex: 1, delayRatio: 0.07 },
  { id: 12, dx: 30, dy: -44, fallY: 74, rotateDeg: -245, width: 5, height: 5, shape: 'square', colorIndex: 2, delayRatio: 0.08 },
  { id: 13, dx: 12, dy: -52, fallY: 84, rotateDeg: 165, width: 6.5, height: 3.5, shape: 'strip', colorIndex: 1, delayRatio: 0.06 },
];

export interface PrCelebrationPalette {
  cardBackground: string;
  cardBorder: string;
  eyebrowText: string;
  exerciseText: string;
  resultText: string;
  badgeBackground: string;
  badgeText: string;
  medallionBackground: string;
  medallionBorder: string;
  trophyFill: string;
  trophyAccent: string;
  glintColor: string;
  confetti: readonly [string, string, string, string];
}

/** Colors for the PR celebration card, strictly from the active theme (blue palette by default, no indigo/purple). */
export function prCelebrationPalette(
  scheme: ResolvedScheme,
  colors: ThemeColors,
  heatSteps: HeatSteps,
): PrCelebrationPalette {
  if (scheme === 'dark') {
    return {
      cardBackground: heatSteps[0],
      cardBorder: colors.primary,
      eyebrowText: heatSteps[4],
      exerciseText: colors.text,
      resultText: colors.text,
      badgeBackground: colors.primary,
      badgeText: colors.onPrimary,
      medallionBackground: colors.primarySoft,
      medallionBorder: heatSteps[3],
      trophyFill: heatSteps[4],
      trophyAccent: colors.text,
      glintColor: colors.onPrimaryDivider,
      confetti: [colors.text, heatSteps[4], colors.primary, heatSteps[2]],
    };
  }
  return {
    cardBackground: colors.primary,
    cardBorder: colors.primaryPressed,
    eyebrowText: colors.onPrimaryMuted,
    exerciseText: colors.onPrimary,
    resultText: colors.onPrimary,
    badgeBackground: colors.onPrimaryFill,
    badgeText: colors.onPrimary,
    medallionBackground: colors.onPrimaryFill,
    medallionBorder: colors.onPrimaryDivider,
    trophyFill: colors.onPrimary,
    trophyAccent: heatSteps[0],
    glintColor: colors.onPrimaryDivider,
    confetti: [colors.onPrimary, heatSteps[0], heatSteps[1], heatSteps[2]],
  };
}
