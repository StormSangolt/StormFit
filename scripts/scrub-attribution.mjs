// Removes AI footers and session links from PR or issue descriptions.
//   npm run scrub:attribution -- 253 254
// Hidden HTML comments are left as they are.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Each pattern must match the whole line, so text that merely mentions these is kept.
const PATTERNS = [
  /^\s*(🤖\s*)?_?Generated (with|by) (\[Claude Code\]\([^)]*\)|Claude Code)\.?_?\s*$/i,
  /^\s*<?https:\/\/claude\.ai\/(code|project)\/\S+\s*$/i,
  /^\s*(Co-Authored-By:.*(Claude|anthropic)|Claude-Session:).*$/i,
  /^_Requested by .*\(https:\/\/claude\.ai\/[^)]*\)_\s*$/i,
];

const gh = (args, input) => execFileSync('gh', args, { encoding: 'utf8', input });

export function scrub(body) {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const kept = lines.filter((line) => !PATTERNS.some((pattern) => pattern.test(line)));
  if (kept.length === lines.length) return body;
  // Drop a horizontal rule or blank lines that only introduced the removed footer.
  while (kept.length && ['', '---'].includes(kept[kept.length - 1].trim())) kept.pop();
  return `${kept.join('\n')}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const numbers = process.argv.slice(2);
  if (numbers.length === 0 || numbers.some((n) => !/^\d+$/.test(n))) {
    console.error('Usage: npm run scrub:attribution -- <PR or issue number> [...]');
    process.exit(2);
  }
  for (const number of numbers) {
    // The issues API covers pull requests too.
    const path = `repos/{owner}/{repo}/issues/${number}`;
    const body = JSON.parse(gh(['api', path])).body ?? '';
    const cleaned = scrub(body);
    if (cleaned === body) {
      console.log(`#${number}: nothing to remove`);
      continue;
    }
    gh(['api', '-X', 'PATCH', path, '--input', '-'], JSON.stringify({ body: cleaned }));
    console.log(`#${number}: cleaned`);
  }
}
