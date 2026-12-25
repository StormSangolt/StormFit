// Creates, lists and removes git worktrees in .worktrees/ the safe way.
//   npm run wt -- <branch>            new worktree (branch from origin/main, or the existing branch)
//   npm run wt -- --list              worktrees with their uncommitted-change count
//   npm run wt -- --remove <name>     remove a clean worktree (and its branch once it is gone on origin)
// node_modules are symlinked (ignored by .gitignore, so they cannot be committed);
// the local Hevy list and apps/mobile/.env.local are copied when present.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = join(ROOT, '.worktrees');
const LINKS = ['node_modules', 'apps/mobile/node_modules'];
const COPIES = ['apps/mobile/assets/data/hevy-exercises.json', 'apps/mobile/.env.local'];

/** Folder name for a branch: `feat/foo-12` -> `feat-foo-12`. */
export function worktreeName(branch) {
  return branch.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
}

/** Parses `git worktree list --porcelain` into [{ path, branch }]. */
export function parseWorktrees(porcelain) {
  return porcelain
    .split('\n\n')
    .filter(Boolean)
    .map((block) => {
      const path = block.match(/^worktree (.+)$/m)?.[1];
      const branch = block.match(/^branch refs\/heads\/(.+)$/m)?.[1] ?? '(detached)';
      return { path, branch };
    })
    .filter((w) => w.path);
}

const git = (args, cwd = ROOT) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const hasRef = (ref) => {
  try {
    git(['rev-parse', '--verify', '--quiet', ref]);
    return true;
  } catch {
    return false;
  }
};
// Delete a branch only when nothing can be lost: it was pushed and the remote branch is
// gone (merged PR), or its commits are already in origin/main. Never-pushed work is kept.
function canDeleteBranch(branch) {
  if (hasRef(`refs/remotes/origin/${branch}`)) return false;
  let pushed = true;
  try {
    git(['config', `branch.${branch}.merge`]);
  } catch {
    pushed = false;
  }
  if (pushed) return true;
  try {
    git(['merge-base', '--is-ancestor', branch, 'origin/main']);
    return true;
  } catch {
    return false;
  }
}
const dirty = (path) => git(['status', '--porcelain'], path).split('\n').filter(Boolean).length;

function add(branch) {
  const path = join(DIR, worktreeName(branch));
  if (existsSync(path)) throw new Error(`${path} already exists`);
  git(['fetch', '--quiet', '--prune', 'origin']);
  if (hasRef(`refs/heads/${branch}`)) git(['worktree', 'add', '--quiet', path, branch]);
  else if (hasRef(`refs/remotes/origin/${branch}`)) git(['worktree', 'add', '--quiet', '--track', '-b', branch, path, `origin/${branch}`]);
  else git(['worktree', 'add', '--quiet', '--no-track', '-b', branch, path, 'origin/main']);
  for (const rel of LINKS) if (existsSync(join(ROOT, rel))) symlinkSync(join(ROOT, rel), join(path, rel));
  for (const rel of COPIES) if (existsSync(join(ROOT, rel))) copyFileSync(join(ROOT, rel), join(path, rel));
  if (dirty(path) > 0) throw new Error(`setup left changes git would commit in ${path}; check .gitignore`);
  console.log(`${path} (${branch})`);
}

function list() {
  for (const { path, branch } of parseWorktrees(git(['worktree', 'list', '--porcelain']))) {
    const changes = existsSync(path) ? `${dirty(path)} changes` : 'missing';
    console.log(`${branch.padEnd(40)} ${changes.padEnd(11)} ${path}`);
  }
}

function remove(name) {
  const path = join(DIR, worktreeName(name));
  const entry = parseWorktrees(git(['worktree', 'list', '--porcelain'])).find((w) => w.path === path);
  if (!entry) throw new Error(`no worktree at ${path} (npm run wt -- --list)`);
  const changes = dirty(path);
  if (changes > 0) throw new Error(`${changes} uncommitted changes in ${path}; commit or discard them first`);
  git(['worktree', 'remove', '--force', path]); // --force: only ignored files (symlinks, copies) are left
  git(['fetch', '--quiet', '--prune', 'origin']);
  const { branch } = entry;
  if (branch !== '(detached)' && canDeleteBranch(branch)) {
    git(['branch', '-D', branch]);
    console.log(`removed ${path} and branch ${branch}`);
  } else {
    console.log(`removed ${path}; kept branch ${branch} (unpushed work or still on origin)`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [first, second] = process.argv.slice(2);
  try {
    if (first === '--list') list();
    else if (first === '--remove' && second) remove(second);
    else if (first && !first.startsWith('-')) add(first);
    else throw new Error('Usage: npm run wt -- <branch> | --list | --remove <name>');
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
