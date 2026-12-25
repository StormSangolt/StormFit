// Fails when a tracked file must not be in the public repo: Hevy data, local SQL
// dumps, env files, key files, or anything that looks like an exercise catalog.
// Secrets are scanned separately by gitleaks in CI (.gitleaks.toml).
//   npm run check:public
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const FORBIDDEN_PATHS = [
  [/(^|\/)hevy-exercises\.json$/, 'Hevy exercise list (fetch it locally, see docs/OPERATIONS.md)'],
  [/\.local\.sql$/, 'local SQL dump'],
  [/(^|\/)\.env(\.(?!example$)[^/]*)?$/, 'env file (only .env.example may be committed)'],
  [/\.(pem|p8|p12|jks|keystore)$/, 'key or certificate file'],
];

// One exercise row per line in JSON (`"primary_muscle_group"`) or generated SQL (`::text[]`).
const EXERCISE_ROW = /"primary_muscle_group"|::text\[\]/;
// The starter list has 18 rows; a Hevy catalog has hundreds.
export const MAX_EXERCISE_ROWS = 60;

/** Returns one message per problem; empty when the files are fine to publish. */
export function findPublicLeaks(files) {
  const problems = [];
  for (const { path, content } of files) {
    const forbidden = FORBIDDEN_PATHS.find(([pattern]) => pattern.test(path));
    if (forbidden) {
      problems.push(`${path}: ${forbidden[1]}`);
      continue;
    }
    if (content === undefined) continue;
    const rows = content.split('\n').filter((line) => EXERCISE_ROW.test(line)).length;
    if (rows > MAX_EXERCISE_ROWS) {
      problems.push(`${path}: looks like an exercise catalog (${rows} rows, max ${MAX_EXERCISE_ROWS})`);
    }
  }
  return problems;
}

const TEXT_FILE = /\.(json|sql|ts|tsx|js|mjs|cjs|md|csv|txt|toml|ya?ml)$/;
const MAX_TEXT_BYTES = 5 * 1024 * 1024;

function trackedFiles() {
  const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  return paths.map((path) => {
    if (!TEXT_FILE.test(path)) return { path };
    try {
      if (statSync(path).size > MAX_TEXT_BYTES) return { path };
      return { path, content: readFileSync(path, 'utf8') };
    } catch {
      return { path }; // deleted in the working tree
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = findPublicLeaks(trackedFiles());
  if (problems.length > 0) {
    console.error(`Not allowed in the public repo:\n${problems.map((p) => `- ${p}`).join('\n')}`);
    process.exit(1);
  }
  console.log('public: no Hevy data, dumps, env or key files');
}
