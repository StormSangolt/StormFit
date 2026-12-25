/** Android only: saves an export file in a folder the user picks (#341). iOS has «Save to Files» in its share sheet. */
import { Directory } from 'expo-file-system';

/** The code expo-file-system gives when the user leaves the folder picker without choosing. */
const PICKER_CANCELLED = 'ERR_PICKER_CANCELLED';

/**
 * Where the picker opens: Documents. Without it, it can open at the top of the storage, which Android does not let
 * the user choose. Only a hint: a phone without that folder opens the picker somewhere else.
 */
const DOCUMENTS_URI = 'content://com.android.externalstorage.documents/document/primary%3ADocuments';

async function pickFolder(): Promise<Directory | null> {
  try {
    return await Directory.pickDirectoryAsync(DOCUMENTS_URI);
  } catch (error) {
    if ((error as { code?: unknown } | null)?.code === PICKER_CANCELLED) return null;
    throw error;
  }
}

/**
 * Asks for a folder and writes the file there. An earlier export is kept: Android gives the new file
 * another name, like «stormfit-data (1).json». Returns false when the user cancels; throws when saving fails.
 */
export async function saveToPickedFolder(name: string, mimeType: string, content: string): Promise<boolean> {
  const folder = await pickFolder();
  if (!folder) return false;
  const file = folder.createFile(name, mimeType);
  try {
    await file.write(content);
  } catch (error) {
    // Do not leave an empty or half-written file that looks like a backup.
    try {
      file.delete();
    } catch {
      // The write error is the one to report.
    }
    throw error;
  }
  return true;
}
