import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkCodemap, collectCodemap, fileSummary, parseExports, renderCodemap } from './codemap.mjs';

test('fileSummary takes the first sentence of a block comment that opens the file', () => {
  const source = `/**
 * Sets in the active workout: change, add and delete. More detail here.
 */
import { a } from 'b';
`;
  assert.equal(fileSummary(source), 'Sets in the active workout: change, add and delete.');
});

test('fileSummary reads a stand-alone comment after the imports and skips tool comments', () => {
  const source = `/* eslint-disable no-console */
import { a } from 'b';

// Shared error base. Expected failures are values.

export const x = 1;
`;
  assert.equal(fileSummary(source), 'Shared error base.');
});

test('fileSummary ignores a doc comment that belongs to a declaration further down', () => {
  const source = `import { a } from 'b';

/** Muscle groups as Hevy names them. */
export const muscleGroups = [];
`;
  assert.equal(fileSummary(source), null);
});

test('fileSummary returns null when the file has no comment before the first declaration', () => {
  assert.equal(fileSummary(`import x from 'y';\nexport function f() {}\n/** Late. */\n`), null);
});

test('fileSummary shortens a long sentence', () => {
  const summary = fileSummary(`// ${'word '.repeat(40)}\n`);
  assert.ok(summary.length <= 120);
  assert.ok(summary.endsWith('…'));
});

test('parseExports splits values and types from re-exports and declarations', () => {
  const source = `
export { a, type B, c as d } from './x';
export type { E } from './y';
export * from './z';
export function f() {}
export const g = 1;
export interface H {}
`;
  assert.deepEqual(parseExports(source), {
    values: ['a', 'd', "* from './z'", 'f', 'g'],
    types: ['B', 'E', 'H'],
  });
});

test('collectCodemap and renderCodemap list modules, shared folders, exports and missing comments', () => {
  const root = mkdtempSync(join(tmpdir(), 'codemap-'));
  try {
    const src = join(root, 'apps/mobile/src');
    mkdirSync(join(src, 'modules/workout/__tests__'), { recursive: true });
    mkdirSync(join(src, 'lib'), { recursive: true });
    writeFileSync(join(src, 'modules/workout/index.ts'), "/** Workout module. */\nexport { addSet, type Tx } from './sets';\n");
    writeFileSync(join(src, 'modules/workout/sets.ts'), '/** Sets in the active workout. */\nexport const addSet = 1;\n');
    writeFileSync(join(src, 'modules/workout/__tests__/sets.test.ts'), '// ignored\n');
    writeFileSync(join(src, 'lib/log.ts'), 'export const log = 1;\n');

    const areas = collectCodemap(src);
    assert.deepEqual(
      areas.map((a) => a.area),
      ['modules/workout', 'lib'],
    );
    const { text, missing } = renderCodemap(areas);
    assert.equal(missing, 1);
    assert.match(text, /## modules\/workout\n\nWorkout module\.\n\nExports: addSet {2}\nTypes: Tx\n\n- `sets\.ts` Sets in the active workout\./);
    assert.match(text, /## lib\n\n- `log\.ts` —/);
    assert.doesNotMatch(text, /sets\.test/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('checkCodemap reports stale until docs/CODEMAP.md matches the code', () => {
  const root = mkdtempSync(join(tmpdir(), 'codemap-'));
  try {
    mkdirSync(join(root, 'apps/mobile/src/modules/auth'), { recursive: true });
    mkdirSync(join(root, 'docs'));
    writeFileSync(join(root, 'apps/mobile/src/modules/auth/form.ts'), '// Sign-in form rules.\n');
    const first = checkCodemap(root);
    assert.equal(first.stale, true);
    writeFileSync(first.docPath, first.text);
    assert.equal(checkCodemap(root).stale, false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
