import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';

import { installHevyExercises } from './eas-hevy-exercises.mjs';

const LIST = [{ uuid: '10000000-0000-4000-8000-000000000001', id: 'TEST0001', title: 'Test Press' }];

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'eas-hevy-'));
  try {
    fn(dir, join(dir, 'hevy-exercises.json'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('Given HEVY_EXERCISES_JSON with a valid list, when the hook runs, then the list is copied for Metro', () => {
  withDir((dir, target) => {
    const source = join(dir, 'source.json');
    writeFileSync(source, JSON.stringify(LIST));
    const result = installHevyExercises({ HEVY_EXERCISES_JSON: source, REQUIRE_HEVY_EXERCISES: '1' }, target);
    assert.deepEqual(result, { ok: true, message: 'Installed 1 Hevy exercises.' });
    assert.deepEqual(JSON.parse(readFileSync(target, 'utf8')), LIST);
  });
});

test('Given HEVY_EXERCISES_JSON with a gzipped list (EAS 32 KiB limit), when the hook runs, then the unzipped list is written', () => {
  withDir((dir, target) => {
    const source = join(dir, 'source.json.gz');
    writeFileSync(source, gzipSync(JSON.stringify(LIST)));
    assert.equal(installHevyExercises({ HEVY_EXERCISES_JSON: source }, target).ok, true);
    assert.deepEqual(JSON.parse(readFileSync(target, 'utf8')), LIST);
  });
});

test('Given no HEVY_EXERCISES_JSON and REQUIRE_HEVY_EXERCISES=1, when the hook runs, then it fails and copies nothing', () => {
  withDir((_dir, target) => {
    const result = installHevyExercises({ REQUIRE_HEVY_EXERCISES: '1' }, target);
    assert.equal(result.ok, false);
    assert.equal(existsSync(target), false);
  });
});

test('Given no HEVY_EXERCISES_JSON and no requirement, when the hook runs, then it succeeds with the starter list', () => {
  withDir((_dir, target) => {
    const result = installHevyExercises({}, target);
    assert.equal(result.ok, true);
    assert.equal(existsSync(target), false);
  });
});

test('Given an invalid file, when the hook runs, then it fails and copies nothing', () => {
  withDir((dir, target) => {
    const cases = ['not json', '[]', JSON.stringify([{ title: 'No ids' }])];
    for (const content of cases) {
      const source = join(dir, 'source.json');
      writeFileSync(source, content);
      assert.equal(installHevyExercises({ HEVY_EXERCISES_JSON: source }, target).ok, false, content);
      assert.equal(existsSync(target), false, content);
    }
    assert.equal(installHevyExercises({ HEVY_EXERCISES_JSON: join(dir, 'missing.json') }, target).ok, false);
  });
});

test('Given a public build with HEVY_EXERCISES_JSON set, when the hook runs, then the list is left out', () => {
  withDir((dir, target) => {
    const source = join(dir, 'source.json');
    writeFileSync(source, JSON.stringify(LIST));
    const result = installHevyExercises({ HEVY_EXERCISES_JSON: source, STARTER_EXERCISES_ONLY: '1' }, target);
    assert.equal(result.ok, true);
    assert.equal(existsSync(target), false);
  });
});

test('Given a public build where the list is already in place, when the hook runs, then the build fails', () => {
  withDir((_dir, target) => {
    writeFileSync(target, JSON.stringify(LIST));
    assert.equal(installHevyExercises({ STARTER_EXERCISES_ONLY: '1' }, target).ok, false);
  });
});
