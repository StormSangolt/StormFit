/** Address of an exercise's bundled picture, for native code that cannot take a `require` (#356). */
import { Image } from 'react-native';

import { getExerciseImage } from './exerciseImages';

/** In a built app a file, or the name of a resource in the APK. From Metro it is a web address. */
export function exerciseImageUri(hevyTemplateId: string | null | undefined): string | null {
  const image = getExerciseImage(hevyTemplateId);
  return typeof image === 'number' ? (Image.resolveAssetSource(image)?.uri ?? null) : null;
}
