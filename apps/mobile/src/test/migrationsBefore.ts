/** Test helper: the app's migrations as they were before a given one, to test upgrading an older database. */

// The app tsconfig has no Node types; type only what this helper uses (as in lib/__tests__/result.test.ts).
const { cpSync, mkdtempSync, readFileSync, writeFileSync } = jest.requireActual('node:fs') as {
  cpSync: (from: string, to: string, options: { recursive: boolean }) => void;
  mkdtempSync: (prefix: string) => string;
  readFileSync: (path: string, encoding: 'utf8') => string;
  writeFileSync: (path: string, data: string) => void;
};
const { tmpdir } = jest.requireActual('node:os') as { tmpdir: () => string };
const { join } = jest.requireActual('node:path') as { join: (...parts: string[]) => string };

/** A temporary copy of the migrations folder that stops before `tag` (the app version before it). The caller deletes it. */
export function migrationsBefore(tag: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'drizzle-before-'));
  cpSync('drizzle', dir, { recursive: true });
  const journalPath = join(dir, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
  const cut = journal.entries.findIndex((e) => e.tag === tag);
  expect(cut).toBeGreaterThan(0);
  journal.entries = journal.entries.slice(0, cut);
  writeFileSync(journalPath, JSON.stringify(journal));
  return dir;
}
