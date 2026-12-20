import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';
import { readAsStringAsync } from 'expo-file-system/legacy';

import { fail, ok, type Result } from '@/lib/result';
import { log } from '@/lib/log';

import { HEVY_IMPORT_ERRORS } from './errors';

export interface PickedFile {
  name: string;
  text: string;
}

export type TextReader = (uri: string) => Promise<string>;

/**
 * Ways to read a picked file, tried in order. In Expo Go on Android the new
 * `File` API can refuse the picker's cache copy («Missing 'READ' permission»),
 * while the legacy API and `fetch` can read it.
 */
export const defaultReaders: readonly TextReader[] = [
  (uri) => new File(uri).text(),
  (uri) => readAsStringAsync(uri),
  async (uri) => (await fetch(uri)).text(),
];

/** Reads `uri` with the first reader that succeeds. Fails with `readFailed` only when all of them fail. */
export async function readTextFile(uri: string, readers: readonly TextReader[] = defaultReaders): Promise<Result<string>> {
  const errors: unknown[] = [];
  for (const read of readers) {
    try {
      return ok(await read(uri));
    } catch (error) {
      errors.push(error);
    }
  }
  log.error(HEVY_IMPORT_ERRORS.readFailed.meaning, {
    code: HEVY_IMPORT_ERRORS.readFailed.code,
    error: errors,
    flow: 'hevyImport',
    operation: 'readFile',
  });
  return fail(HEVY_IMPORT_ERRORS.readFailed);
}

/** Lets the user choose a file and reads it as text. `ok(null)` when they cancel. */
export async function pickTextFile(): Promise<Result<PickedFile | null>> {
  let uri: string;
  let name: string;
  try {
    // Any type: Android labels CSV files differently from app to app; the content is checked after.
    // The copy in the app's cache is what the file APIs are allowed to read.
    const result = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
    if (result.canceled || !result.assets[0]) return ok(null);
    ({ uri, name } = result.assets[0]);
  } catch (error) {
    log.error(HEVY_IMPORT_ERRORS.readFailed.meaning, {
      code: HEVY_IMPORT_ERRORS.readFailed.code,
      error,
      flow: 'hevyImport',
      operation: 'pickFile',
    });
    return fail(HEVY_IMPORT_ERRORS.readFailed);
  }
  const text = await readTextFile(uri);
  return text.ok ? ok({ name, text: text.value }) : text;
}
