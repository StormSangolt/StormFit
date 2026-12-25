/** Lets the user choose and crop a picture on the phone, and makes it a small square JPEG (#2). */
import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';

import { log } from '@/lib/log';
import { fail, ok, type Result } from '@/lib/result';

import { SOCIAL_ERRORS } from './errors';

/** Enough for the largest place it is shown (64 points) on any phone, and far below the server's 1 MB limit. */
const SIZE = 384;

/** `null` when the user closes the picker. A re-saved JPEG has none of the photo's location or camera data. */
export async function pickAvatar(): Promise<Result<ArrayBuffer | null>> {
  try {
    // The phone's own picker needs no permission: the app gets only the chosen picture.
    const picked = await launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
    const asset = picked.canceled ? undefined : picked.assets[0];
    if (!asset) return ok(null);
    // Not every phone keeps the crop square, so the middle is cut out here too.
    const side = Math.min(asset.width, asset.height);
    const image = await ImageManipulator.manipulate(asset.uri)
      .crop({ originX: Math.floor((asset.width - side) / 2), originY: Math.floor((asset.height - side) / 2), width: side, height: side })
      .resize({ width: SIZE, height: SIZE })
      .renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    const file = new File(saved.uri);
    const bytes = await file.arrayBuffer();
    file.delete();
    return ok(bytes);
  } catch (error) {
    const unreadable = SOCIAL_ERRORS.avatarUnreadable;
    log.warn(unreadable.meaning, { code: unreadable.code, flow: 'social', operation: 'pickAvatar', error });
    return fail(unreadable);
  }
}
