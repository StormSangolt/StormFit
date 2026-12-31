/** Archivo (SIL OFL 1.1, see assets/fonts): one file per weight, so both platforms draw the real weights. */
import { useFonts } from 'expo-font';

/** Bold text from this size up is set in the wide cut, like the headings. */
const WIDE_FROM = 20;

export const fonts = {
  regular: 'Archivo-Regular',
  medium: 'Archivo-Medium',
  semiBold: 'Archivo-SemiBold',
  bold: 'Archivo-Bold',
  /** Headings and big numbers. */
  wide: 'Archivo-Wide',
} as const;

/** The font file for a weight and size. Weight and family are one choice here: a file has only one weight. */
export function fontFor(weight: string | number | undefined, size = 14): string {
  const w = weight === 'bold' ? 700 : Number(weight) || 400;
  if (w >= 700) return size >= WIDE_FROM ? fonts.wide : fonts.bold;
  if (w >= 600) return fonts.semiBold;
  return w >= 500 ? fonts.medium : fonts.regular;
}

/** True once text can be drawn. A font that fails to load never stops the app: the phone's own is used. */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts({
    [fonts.regular]: require('@/assets/fonts/Archivo-Regular.ttf'),
    [fonts.medium]: require('@/assets/fonts/Archivo-Medium.ttf'),
    [fonts.semiBold]: require('@/assets/fonts/Archivo-SemiBold.ttf'),
    [fonts.bold]: require('@/assets/fonts/Archivo-Bold.ttf'),
    [fonts.wide]: require('@/assets/fonts/Archivo-Wide.ttf'),
  });
  return loaded || error !== null;
}
