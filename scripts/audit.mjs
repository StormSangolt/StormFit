// Finds translation keys that no source file seems to use. Heuristic: a key counts as used if its
// full dotted path, or its last segment (plural suffixes removed), appears inside quotes in app code.
// The result is a heuristic: dynamic keys such as t(`status.${x}`) show up as false positives, and a
// common last segment can hide a truly unused key. Check each key by hand before deleting it.
//   npm run audit
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../apps/mobile/', import.meta.url));
const locales = join(src, 'src/i18n/locales/nb');

export function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([key, value]) =>
    value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

export function candidates(key) {
  const path = key.replace(/_(zero|one|two|few|many|other)$/, '');
  return [path, path.split('.').pop()];
}

export function isUsed(key, code) {
  return candidates(key).some((c) => new RegExp(`['"\`.]${c.replace(/\./g, '\\.')}['"\`]`).test(code));
}

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (name === 'node_modules' || name === 'locales' || name === '__tests__' || name === '.expo') return [];
    if (statSync(full).isDirectory()) return files(full);
    return /\.(tsx?|jsx?)$/.test(name) && !/\.test\./.test(name) ? [full] : [];
  });
}

if (process.argv[1] && import.meta.url.endsWith(basename(process.argv[1]))) {
  const code = files(join(src, 'src')).map((f) => readFileSync(f, 'utf8')).join('\n');
  const unused = [];
  let total = 0;
  for (const file of readdirSync(locales).filter((f) => f.endsWith('.json'))) {
    const ns = file.replace(/\.json$/, '');
    for (const key of flatten(JSON.parse(readFileSync(join(locales, file), 'utf8')))) {
      total += 1;
      if (!isUsed(key, code)) unused.push(`${ns}:${key}`);
    }
  }
  console.log(`i18n: ${unused.length} av ${total} nøkler ser ubrukte ut (heuristikk: sjekk hver nøkkel for hånd før du sletter).`);
  for (const k of unused.slice(0, 40)) console.log(`  ${k}`);
  if (unused.length > 40) console.log(`  … og ${unused.length - 40} til`);
}
