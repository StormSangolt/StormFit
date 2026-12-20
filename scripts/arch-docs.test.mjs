import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  checkArchDocs,
  checkMarkdownLinks,
  extractBlock,
  localLinks,
  parseModuleImports,
  parseSyncedEntities,
  renderModuleGraph,
  renderSyncedEntities,
  replaceBlock,
} from './arch-docs.mjs';

test('parseModuleImports finds value and type imports, including multi-line ones', () => {
  const source = `
import { a } from '@/modules/workout';
import type { B } from '@/modules/stats';
import {
  c,
  d,
} from '@/modules/sync';
import { local } from './relative';
`;
  assert.deepEqual(parseModuleImports(source), [
    { target: 'workout', typeOnly: false },
    { target: 'stats', typeOnly: true },
    { target: 'sync', typeOnly: false },
  ]);
});

test('renderModuleGraph lists edges sorted and marks type-only edges and leaves', () => {
  const text = renderModuleGraph({
    modules: ['auth', 'stats', 'workout'],
    edges: [
      { from: 'workout', to: 'stats', typeOnly: true },
      { from: 'workout', to: 'sync', typeOnly: false },
    ],
  });
  assert.equal(
    text,
    ['- `workout` → `stats` (type only), `sync`', '', 'Leaves (no imports from other modules): `auth`, `stats`.'].join(
      '\n',
    ),
  );
});

const ENTITIES_SOURCE = `
export const SYNCED_ENTITIES = ['workouts.workouts', 'workouts.sets'] as const;
export const ENTITIES = {
  'workouts.workouts': {
    table: workouts,
    idColumn: workouts.id,
  },
  'workouts.sets': {
    table: sets,
    idColumn: sets.id,
  },
};
`;
const SCHEMA = `
export const workouts = sqliteTable('workouts', {});
export const sets = sqliteTable('sets', {});
`;

test('parseSyncedEntities keeps push order and resolves local SQLite table names', () => {
  assert.deepEqual(parseSyncedEntities(ENTITIES_SOURCE, SCHEMA), [
    { entity: 'workouts.workouts', table: 'workouts' },
    { entity: 'workouts.sets', table: 'sets' },
  ]);
});

test('parseSyncedEntities fails on an entity without a local table', () => {
  const source = ENTITIES_SOURCE.replace("  'workouts.sets': {\n    table: sets,\n    idColumn: sets.id,\n  },\n", '');
  assert.throws(() => parseSyncedEntities(source, SCHEMA), /No ENTITIES table for workouts\.sets/);
});

test('renderSyncedEntities renders a markdown table', () => {
  assert.equal(
    renderSyncedEntities([{ entity: 'workouts.sets', table: 'sets' }]),
    ['| Synced entity | Local SQLite table |', '| --- | --- |', '| `workouts.sets` | `sets` |'].join('\n'),
  );
});

test('replaceBlock replaces only the marked block', () => {
  const doc = 'before\n<!-- BEGIN GENERATED:x -->\nold\n<!-- END GENERATED:x -->\nafter';
  assert.equal(replaceBlock(doc, 'x', 'new'), 'before\n<!-- BEGIN GENERATED:x -->\nnew\n<!-- END GENERATED:x -->\nafter');
  assert.equal(extractBlock(replaceBlock(doc, 'x', 'new'), 'x'), 'new');
});

test('replaceBlock fails when a marker is missing', () => {
  assert.throws(() => replaceBlock('no markers', 'x', 'new'), /Missing marker/);
});

test('localLinks keeps relative links without fragments and ignores external links', () => {
  const markdown = '[a](ARCHITECTURE.md) [b](../SPEC.md#sync) [c](https://example.com) [d](#top) [e](mailto:a@b.c)';
  assert.deepEqual(localLinks(markdown), ['ARCHITECTURE.md', '../SPEC.md']);
});

test('localLinks ignores links inside code fences and inline code', () => {
  const markdown = '`[x](missing-inline.md)`\n\n```md\n[y](missing-fence.md)\n```\n\n[real](ARCHITECTURE.md)';
  assert.deepEqual(localLinks(markdown), ['ARCHITECTURE.md']);
});

test('checkMarkdownLinks reports broken relative links in markdown files', () => {
  const root = mkdtempSync(join(tmpdir(), 'arch-docs-'));
  try {
    mkdirSync(join(root, 'docs'));
    writeFileSync(join(root, 'README.md'), '[ok](docs/a.md) [bad](docs/missing.md)\n```md\n[ignored](docs/fake.md)\n```\n');
    writeFileSync(join(root, 'docs', 'a.md'), '[up](../README.md) [badup](../nope.md)\n');
    assert.deepEqual(checkMarkdownLinks(root), ['README.md: docs/missing.md', 'docs/a.md: ../nope.md']);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('docs/ARCHITECTURE.md has current generated blocks and no broken local links', () => {
  const result = checkArchDocs();
  assert.deepEqual(result.staleBlocks, []);
  assert.deepEqual(result.brokenLinks, []);
});
