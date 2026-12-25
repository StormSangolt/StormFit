#!/usr/bin/env node
// Fails if any translation key exists in one language but not another.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../apps/mobile/src/i18n/locales/', import.meta.url));
const languages = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

function flatten(obj, prefix = '') {
  return Object.entries(obj).flatMap(([key, value]) =>
    value && typeof value === 'object' ? flatten(value, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

const keys = new Map(); // "ns:key" -> Set(languages)
for (const lang of languages) {
  for (const file of readdirSync(join(root, lang)).filter((f) => f.endsWith('.json'))) {
    const ns = file.replace(/\.json$/, '');
    const json = JSON.parse(readFileSync(join(root, lang, file), 'utf8'));
    for (const key of flatten(json)) {
      const id = `${ns}:${key}`;
      if (!keys.has(id)) keys.set(id, new Set());
      keys.get(id).add(lang);
    }
  }
}

const problems = [...keys].filter(([, langs]) => langs.size !== languages.length);
for (const [id, langs] of problems) {
  const missing = languages.filter((l) => !langs.has(l));
  console.error(`Missing in ${missing.join(', ')}: ${id}`);
}
if (problems.length > 0) {
  console.error(`\n${problems.length} translation key(s) missing.`);
  process.exit(1);
}
console.log(`i18n OK: ${keys.size} keys in ${languages.join(', ')}.`);
