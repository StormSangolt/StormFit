import test from 'node:test';
import assert from 'node:assert/strict';
import { candidates, flatten, isUsed } from './audit.mjs';

test('flatten gives dotted paths for nested keys', () => {
  assert.deepEqual(flatten({ a: { b: 'x' }, c: 'y' }), ['a.b', 'c']);
});

test('candidates strip plural suffixes and add the last segment', () => {
  assert.deepEqual(candidates('sets.count_other'), ['sets.count', 'count']);
});

test('a key used by its full path counts as used', () => {
  assert.equal(isUsed('active.title', "t('active.title')"), true);
});

test('a key used by its last segment counts as used', () => {
  assert.equal(isUsed('active.title', "const { t } = useTranslation('workout'); t('title')"), true);
});

test('a key that appears nowhere is reported as unused', () => {
  assert.equal(isUsed('active.moveUp', "t('title')"), false);
});

test('a bare word without quotes does not count as use', () => {
  assert.equal(isUsed('active.moveUp', 'const moveUp = 1'), false);
});
