// Keeps the generated blocks in docs/ARCHITECTURE.md in step with the code, and checks that
// relative links in the repo's markdown files exist.
//   npm run docs:arch     update the generated blocks
//   npm run docs:check    fail if a block or docs/CODEMAP.md is stale or a local link is broken
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { checkCodemap } from './codemap.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DOC_PATH = join(ROOT, 'docs', 'ARCHITECTURE.md');

/** Imports of another module through `@/modules/<name>`; relative imports are ignored. */
export function parseModuleImports(source) {
  const imports = [];
  const re = /\b(?:import|export)\s+(type\s+)?[^;]*?from\s+['"]@\/modules\/([A-Za-z0-9_-]+)['"]/g;
  for (const match of source.matchAll(re)) imports.push({ target: match[2], typeOnly: Boolean(match[1]) });
  return imports;
}

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name === '__tests__' || name === 'node_modules') return [];
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}

/** Module names and the imports between them from non-test source. */
export function collectModuleGraph(modulesDir) {
  const modules = readdirSync(modulesDir)
    .filter((name) => statSync(join(modulesDir, name)).isDirectory())
    .sort();
  const kinds = new Map(); // "from|to" -> Set('value' | 'type')
  for (const from of modules) {
    for (const file of sourceFiles(join(modulesDir, from))) {
      for (const { target, typeOnly } of parseModuleImports(readFileSync(file, 'utf8'))) {
        if (target === from || !modules.includes(target)) continue;
        const key = `${from}|${target}`;
        if (!kinds.has(key)) kinds.set(key, new Set());
        kinds.get(key).add(typeOnly ? 'type' : 'value');
      }
    }
  }
  const edges = [...kinds].map(([key, set]) => {
    const [from, to] = key.split('|');
    return { from, to, typeOnly: !set.has('value') };
  });
  return { modules, edges };
}

export function renderModuleGraph({ modules, edges }) {
  const byFrom = new Map();
  for (const edge of edges) {
    if (!byFrom.has(edge.from)) byFrom.set(edge.from, []);
    byFrom.get(edge.from).push(edge);
  }
  const lines = [];
  for (const from of [...modules].sort()) {
    const list = byFrom.get(from);
    if (!list) continue;
    const targets = list
      .sort((a, b) => a.to.localeCompare(b.to))
      .map((e) => `\`${e.to}\`${e.typeOnly ? ' (type only)' : ''}`)
      .join(', ');
    lines.push(`- \`${from}\` → ${targets}`);
  }
  const leaves = [...modules].sort().filter((m) => !byFrom.has(m));
  if (leaves.length > 0) {
    lines.push('', `Leaves (no imports from other modules): ${leaves.map((m) => `\`${m}\``).join(', ')}.`);
  }
  return lines.join('\n');
}

function matchOrThrow(source, re, what) {
  const match = source.match(re);
  if (!match) throw new Error(`${what} not found`);
  return match;
}

/** Synced entities in push order and their local SQLite table names, from entities.ts and schema.ts. */
export function parseSyncedEntities(entitiesSource, schemaSource) {
  const [, entityList] = matchOrThrow(
    entitiesSource,
    /export const SYNCED_ENTITIES\s*=\s*\[([\s\S]*?)\]\s*as const/,
    'SYNCED_ENTITIES',
  );
  const entities = [...entityList.matchAll(/['"]([^'"]+)['"]/g)].map((m) => m[1]);
  const tableNames = new Map(
    [...schemaSource.matchAll(/export const (\w+)\s*=\s*sqliteTable\(\s*['"]([^'"]+)['"]/g)].map((m) => [m[1], m[2]]),
  );
  return entities.map((entity) => {
    const escaped = entity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const entry = entitiesSource.match(new RegExp(`['"]${escaped}['"]\\s*:\\s*\\{\\s*table:\\s*(\\w+)`));
    const localVar = entry?.[1];
    if (!localVar) throw new Error(`No ENTITIES table for ${entity}`);
    return { entity, table: tableNames.get(localVar) ?? localVar };
  });
}

export function renderSyncedEntities(rows) {
  return [
    '| Synced entity | Local SQLite table |',
    '| --- | --- |',
    ...rows.map(({ entity, table }) => `| \`${entity}\` | \`${table}\` |`),
  ].join('\n');
}

/** Replaces the content between the generated-block markers; throws if the markers are missing or repeated. */
export function replaceBlock(markdown, name, content) {
  const begin = `<!-- BEGIN GENERATED:${name} -->`;
  const end = `<!-- END GENERATED:${name} -->`;
  const start = markdown.indexOf(begin);
  if (start === -1) throw new Error(`Missing marker: ${begin}`);
  if (markdown.indexOf(begin, start + 1) !== -1) throw new Error(`Duplicate marker: ${begin}`);
  const stop = markdown.indexOf(end, start + begin.length);
  if (stop === -1) throw new Error(`Missing marker: ${end}`);
  const before = markdown.slice(0, start + begin.length);
  const after = markdown.slice(stop);
  return `${before}\n${content}\n${after}`;
}

export function extractBlock(markdown, name) {
  const begin = `<!-- BEGIN GENERATED:${name} -->`;
  const end = `<!-- END GENERATED:${name} -->`;
  const start = markdown.indexOf(begin);
  if (start === -1) return null;
  const stop = markdown.indexOf(end, start + begin.length);
  if (stop === -1) return null;
  return markdown.slice(start + begin.length, stop).trim();
}

/** Relative markdown links (not http/mailto/anchor-only), with fragments removed. Code blocks and inline code are ignored. */
export function localLinks(markdown) {
  const links = [];
  const text = markdown.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const re = /\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const match of text.matchAll(re)) {
    const href = match[1];
    if (/^(https?:|mailto:|#)/.test(href)) continue;
    links.push(href.replace(/#.*$/, ''));
  }
  return [...new Set(links)];
}

const SKIP_DIRS = new Set(['.git', '.worktrees', 'node_modules', '.expo', 'dist', 'coverage']);

function markdownFiles(dir) {
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      if (SKIP_DIRS.has(name)) return [];
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return markdownFiles(full);
      return name.endsWith('.md') ? [full] : [];
    });
}

/** Relative links in every markdown file under `root` that point to a missing file. */
export function checkMarkdownLinks(root = ROOT) {
  const broken = [];
  for (const file of markdownFiles(root)) {
    for (const href of localLinks(readFileSync(file, 'utf8'))) {
      if (!existsSync(resolve(dirname(file), href))) broken.push(`${relative(root, file).replaceAll('\\', '/')}: ${href}`);
    }
  }
  return broken;
}

export function checkArchDocs(root = ROOT) {
  const docPath = join(root, 'docs', 'ARCHITECTURE.md');
  const modulesDir = join(root, 'apps/mobile/src/modules');
  const entitiesSource = readFileSync(join(modulesDir, 'sync/entities.ts'), 'utf8');
  const schemaSource = readFileSync(join(root, 'apps/mobile/src/db/schema.ts'), 'utf8');
  const blocks = {
    'module-graph': renderModuleGraph(collectModuleGraph(modulesDir)),
    'synced-entities': renderSyncedEntities(parseSyncedEntities(entitiesSource, schemaSource)),
  };
  const doc = readFileSync(docPath, 'utf8');
  const staleBlocks = Object.entries(blocks)
    .filter(([name, content]) => extractBlock(doc, name) !== content)
    .map(([name]) => name);
  const brokenLinks = checkMarkdownLinks(root);
  let updated = doc;
  for (const [name, content] of Object.entries(blocks)) updated = replaceBlock(updated, name, content);
  return { docPath, staleBlocks, brokenLinks, updated, stale: updated !== doc };
}

function main() {
  const check = process.argv.includes('--check');
  const result = checkArchDocs();
  if (check) {
    const problems = [];
    if (result.staleBlocks.length > 0) {
      problems.push(`stale generated blocks: ${result.staleBlocks.join(', ')} (run npm run docs:arch)`);
    }
    if (checkCodemap().stale) problems.push('docs/CODEMAP.md is stale (run npm run docs:codemap)');
    for (const broken of result.brokenLinks) problems.push(`broken link: ${broken}`);
    if (problems.length > 0) {
      console.error(`docs: ${problems.join('; ')}`);
      process.exit(1);
    }
    console.log('docs: generated blocks, code map and links OK');
    return;
  }
  if (result.stale) writeFileSync(result.docPath, result.updated);
  console.log(
    result.stale
      ? `docs/ARCHITECTURE.md: updated ${result.staleBlocks.length} generated block(s)`
      : 'docs/ARCHITECTURE.md: up to date',
  );
  if (result.brokenLinks.length > 0) {
    console.error(`docs: broken links: ${result.brokenLinks.join(', ')}`);
    process.exit(1);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main();
}
