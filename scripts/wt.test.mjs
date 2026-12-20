import assert from 'node:assert/strict';
import test from 'node:test';

import { parseWorktrees, worktreeName } from './wt.mjs';

test('Given branch names with slashes, when naming the worktree folder, then they become safe folder names', () => {
  assert.equal(worktreeName('feat/eas-hevy-exercises'), 'feat-eas-hevy-exercises');
  assert.equal(worktreeName('fix/#12 bug'), 'fix-12-bug');
});

test('Given git worktree list --porcelain output, when parsing, then each worktree has its path and branch', () => {
  const porcelain = [
    'worktree /repo\nHEAD abc\nbranch refs/heads/main',
    'worktree /repo/.worktrees/feat-x\nHEAD def\nbranch refs/heads/feat/x',
    'worktree /repo/.worktrees/old\nHEAD 123\ndetached',
  ].join('\n\n');
  assert.deepEqual(parseWorktrees(porcelain), [
    { path: '/repo', branch: 'main' },
    { path: '/repo/.worktrees/feat-x', branch: 'feat/x' },
    { path: '/repo/.worktrees/old', branch: '(detached)' },
  ]);
});
