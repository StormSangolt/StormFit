/** Saves the drawn picture of a workout as a PNG and opens the phone's share menu. */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { PixelRatio, Platform } from 'react-native';
import type Svg from 'react-native-svg';

import { log } from '@/lib/log';
import { fail, ok, type Result } from '@/lib/result';

import { WORKOUT_ERRORS } from './errors';

const FILE_NAME = 'stormfit-workout.png';

/** The drawing as PNG in base64; `svg` must be shown at `width` in screen pixels. iOS counts the size in points and draws at the screen's own density, Android in pixels. */
function toPng(svg: Svg, width: number, height: number): Promise<string> {
  const density = Platform.OS === 'ios' ? PixelRatio.get() : 1;
  return new Promise((resolve, reject) => {
    svg.toDataURL(
      (base64?: string) => {
        if (base64) resolve(base64.replace(/^data:[^,]*,|\s/g, ''));
        else reject(new Error('The drawing gave no picture'));
      },
      { width: Math.round(width / density), height: Math.round(height / density) },
    );
  });
}

/** False when the phone has nothing to share with. Closing the share menu without sharing is fine too. */
export async function sharePicture(svg: Svg, width: number, height: number, title: string): Promise<Result<boolean>> {
  try {
    if (!(await Sharing.isAvailableAsync())) return ok(false);
    const base64 = await toPng(svg, width, height);
    const file = new File(Paths.cache, FILE_NAME);
    file.create({ overwrite: true });
    await file.write(base64, { encoding: 'base64' });
    await Sharing.shareAsync(file.uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: title });
    return ok(true);
  } catch (error) {
    log.error(WORKOUT_ERRORS.shareFailed.meaning, {
      code: WORKOUT_ERRORS.shareFailed.code,
      flow: 'workout',
      operation: 'sharePicture',
      error,
    });
    return fail(WORKOUT_ERRORS.shareFailed);
  }
}
