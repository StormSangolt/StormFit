import { HEVY_IMPORT_ERRORS, readTextFile } from '@/modules/hevyImport';
import { setLogSink } from '@/lib/log';

describe('#85 reading the chosen file', () => {
  test('Given the file API refuses the picked file (Expo Go: missing READ permission), when I choose it, then it is read another way', async () => {
    const refused = jest.fn(async () => {
      throw new Error("Call to function 'FileSystemFile.text' has been rejected. Missing 'READ' permission");
    });
    const legacy = jest.fn(async () => 'title,start_time\n');
    const result = await readTextFile('file:///cache/DocumentPicker/workouts.csv', [refused, legacy]);
    expect(result).toEqual({ ok: true, value: 'title,start_time\n' });
    expect(legacy).toHaveBeenCalledWith('file:///cache/DocumentPicker/workouts.csv');
  });

  test('Given no way can read the file, when I choose it, then I get the read error code', async () => {
    const restore = setLogSink(() => {});
    try {
      const failing = async () => {
        throw new Error('nope');
      };
      expect(await readTextFile('file:///x.csv', [failing, failing])).toEqual({ ok: false, code: HEVY_IMPORT_ERRORS.readFailed.code });
    } finally {
      restore();
    }
  });
});
