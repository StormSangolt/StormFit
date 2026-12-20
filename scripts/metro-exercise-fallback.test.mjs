import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MOBILE_DIR = path.join(ROOT, 'apps', 'mobile');
const STARTER_PATH = path.join(MOBILE_DIR, 'assets', 'data', 'starter-exercises.json');
const HEVY_PATH = path.join(MOBILE_DIR, 'assets', 'data', 'hevy-exercises.json');
const ORIGIN_PATH = path.join(MOBILE_DIR, 'src', 'modules', 'exercises', 'bundledExercises.ts');

const require = createRequire(import.meta.url);
const config = require(path.join(MOBILE_DIR, 'metro.config.js'));

const makeContext = (originModulePath = ORIGIN_PATH) => ({
  originModulePath,
  resolveRequest: () => ({ type: 'sourceFile', filePath: STARTER_PATH }),
});

test('Metro resolves bundledExercises to starter-exercises.json when hevy-exercises.json is absent', () => {
  const originalExistsSync = fs.existsSync;
  fs.existsSync = (target) => (target === HEVY_PATH ? false : originalExistsSync(target));
  try {
    const result = config.resolver.resolveRequest(makeContext(), '@/assets/data/starter-exercises.json', 'android');
    assert.deepEqual(result, { type: 'sourceFile', filePath: STARTER_PATH });
  } finally {
    fs.existsSync = originalExistsSync;
  }
});

test('Metro resolves bundledExercises to hevy-exercises.json when it exists locally', () => {
  const originalExistsSync = fs.existsSync;
  fs.existsSync = (target) => (target === HEVY_PATH ? true : originalExistsSync(target));
  try {
    const result = config.resolver.resolveRequest(makeContext(), '@/assets/data/starter-exercises.json', 'android');
    assert.deepEqual(result, { type: 'sourceFile', filePath: HEVY_PATH });
  } finally {
    fs.existsSync = originalExistsSync;
  }
});

test('Metro leaves starter-exercises.json imports from other files unchanged', () => {
  const originalExistsSync = fs.existsSync;
  fs.existsSync = (target) => (target === HEVY_PATH ? true : originalExistsSync(target));
  try {
    const otherOrigin = path.join(MOBILE_DIR, 'src', 'modules', 'exercises', 'other.ts');
    const result = config.resolver.resolveRequest(makeContext(otherOrigin), '@/assets/data/starter-exercises.json', 'android');
    assert.deepEqual(result, { type: 'sourceFile', filePath: STARTER_PATH });
  } finally {
    fs.existsSync = originalExistsSync;
  }
});
