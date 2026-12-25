// Short context for an issue or a PR in one call, instead of several gh calls with noise.
//   npm run issue:brief -- <N>   title, labels, milestone, body, comments (build brief), files named
//   npm run pr:brief -- <N>      title, issue, CI, size per file, modules, and which review it needs
// Uses the REST API like pr-status and pr-guard.
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

import { classifyPaths, loadPr } from './pr-guard.mjs';
import { summarizeChecks } from './pr-status.mjs';

const REPO = process.env.GH_REPO || 'StormSangolt/StormFit';

/** Markdown without HTML comments, images and runs of blank lines. */
export function tidy(markdown) {
  return (markdown || '')
    .replace(/\r\n/g, '\n')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)|<img\b[^>]*>/g, '[bilde]')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Repo paths named in backticks (`apps/...`, `scripts/x.mjs`, `docs/PLAN.md`), in order, without duplicates. */
export function namedFiles(texts) {
  const files = [];
  const re = /`((?:apps|services|supabase|scripts|docs|\.github|\.claude)\/[^`\s]+|[A-Z][A-Z_]*\.md)`/g;
  for (const text of texts) {
    for (const match of (text || '').matchAll(re)) {
      if (!files.includes(match[1])) files.push(match[1]);
    }
  }
  return files;
}

export function renderIssueBrief(issue, comments) {
  const labels = issue.labels.map((l) => (typeof l === 'string' ? l : l.name));
  const lines = [
    `#${issue.number} ${issue.title} [${issue.state}]`,
    `labels: ${labels.join(', ') || '–'} · milepæl: ${issue.milestone?.title ?? '–'}`,
    '',
    tidy(issue.body),
  ];
  for (const comment of comments) {
    lines.push('', `--- kommentar ${comment.user.login} ${comment.created_at.slice(0, 10)}`, tidy(comment.body));
  }
  const files = namedFiles([issue.body, ...comments.map((c) => c.body)]);
  if (files.length > 0) lines.push('', `Filer nevnt: ${files.join(', ')}`);
  return lines.join('\n');
}

// PRs touching these need the independent review (CLAUDE.md: sync, outbox, schema, migrations, auth, data flow).
const REVIEW_PATHS = [
  /^apps\/mobile\/src\/(modules\/(sync|auth)|db|wiring)\//,
  /^apps\/mobile\/drizzle\//,
  /^apps\/mobile\/src\/lib\/(supabase|authRefreshGuard|offlineMode|repositoryDeps)\.ts$/,
  /^supabase\/(migrations|tests)\//,
  /^services\//,
  /(^|\/)(writes|\w*[Ss]torage)\.ts$/,
];
// A changed line with one of these writes synced data, wherever the file is.
const REVIEW_CODE = /\b(writeAndQueue|queueUpsert|queueDelete|upsertLocalRow|enqueue)\s*\(/;

const isSource = (path) => !/(^|\/)__tests__\/|\.test\.[cm]?[jt]sx?$/.test(path);

/** Files that make a PR need the independent subagent review, with the reason for each. */
export function reviewReasons(files) {
  const reasons = [];
  for (const file of files) {
    const path = file.filename;
    if (!isSource(path)) continue;
    if (REVIEW_PATHS.some((re) => re.test(path))) reasons.push(path);
    else if ((file.patch || '').split('\n').some((l) => /^[+-]/.test(l) && REVIEW_CODE.test(l))) {
      reasons.push(`${path} (skriver til outbox)`);
    }
  }
  return reasons;
}

/** Areas a PR touches: `mobile:<module>`, `mobile:<folder>`, `supabase`, `scripts`, `docs`, ... */
export function touchedAreas(paths) {
  const areas = new Set();
  for (const path of paths) {
    const module = path.match(/^apps\/mobile\/src\/modules\/([^/]+)\//);
    const folder = path.match(/^apps\/mobile\/src\/([^/]+)\//);
    if (module) areas.add(`mobile:${module[1]}`);
    else if (folder) areas.add(`mobile:${folder[1]}`);
    else if (path.startsWith('apps/mobile/')) areas.add('mobile');
    else if (path.endsWith('.md')) areas.add('docs');
    else areas.add(path.split('/')[0]);
  }
  return [...areas].sort();
}

export function reviewAdvice(files) {
  const kind = classifyPaths(files.map((f) => f.filename));
  if (kind !== 'code') return `ingen (${kind === 'docs' ? 'docs-only' : 'test-only'}; se pr:guard)`;
  const reasons = reviewReasons(files);
  if (reasons.length > 0) return `uavhengig (stormfit-review) – ${reasons.join(', ')}`;
  return 'én Claude-sjekk (ingen sync, outbox, schema, migrering eller auth)';
}

export function renderPrBrief(pr, files, runs) {
  const state = pr.merged ? 'merget' : pr.draft ? 'draft' : pr.state;
  const closes = /(?:closes|fixes|resolves)\s+#(\d+)/i.exec(pr.body || '')?.[1];
  const add = files.reduce((n, f) => n + f.additions, 0);
  const del = files.reduce((n, f) => n + f.deletions, 0);
  const mark = { added: 'A', removed: 'D', renamed: 'R', modified: 'M' };
  return [
    `#${pr.number} ${pr.title} [${state}]`,
    `issue: ${closes ? `#${closes}` : 'MANGLER «Closes #N»'} · CI: ${summarizeChecks(runs)} · +${add} −${del} i ${files.length} filer`,
    `områder: ${touchedAreas(files.map((f) => f.filename)).join(', ') || '–'}`,
    `review: ${reviewAdvice(files)}`,
    '',
    ...files.map((f) => `${mark[f.status] ?? '?'} ${f.filename} +${f.additions} −${f.deletions}`),
  ].join('\n');
}

function loadIssue(number) {
  const gh = (path) => JSON.parse(execFileSync('gh', ['api', `repos/${REPO}/${path}`], { encoding: 'utf8', maxBuffer: 1 << 26 }));
  return { issue: gh(`issues/${number}`), comments: gh(`issues/${number}/comments?per_page=100`) };
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const [kind, number] = process.argv.slice(2);
  if (!['issue', 'pr'].includes(kind) || !/^\d+$/.test(number ?? '')) {
    console.error('Usage: npm run issue:brief -- <N> | npm run pr:brief -- <N>');
    process.exit(2);
  }
  if (kind === 'issue') {
    const { issue, comments } = loadIssue(number);
    console.log(renderIssueBrief(issue, comments));
  } else {
    const { pr, files, runs } = loadPr(number);
    console.log(renderPrBrief(pr, files, runs));
  }
}
