#!/usr/bin/env node
// Fetches Hevy's built-in exercise templates and writes them to
// apps/mobile/assets/data/hevy-exercises.json, which the app seeds locally.
//
// Usage (needs a Hevy Pro API key from https://hevy.com/settings?developer):
//   HEVY_API_KEY=... npm run hevy:exercises
//
// The key is read from the environment only. It is never written to disk or
// printed. Custom exercises (yours) are skipped: only Hevy's standard list.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiKey = process.env.HEVY_API_KEY;
if (!apiKey) {
  console.error('Set HEVY_API_KEY in the environment (Hevy → Settings → Developer).');
  process.exit(1);
}

// Our exercise ids are UUIDs (Postgres `uuid`), Hevy's are short strings. Derive a
// stable UUID v5 from the Hevy id so every device and the server agree on it.
const NAMESPACE = '6f1d2c3e-8a4b-5c6d-9e0f-1a2b3c4d5e6f';
function uuidV5(name) {
  const ns = Buffer.from(NAMESPACE.replace(/-/g, ''), 'hex');
  const hash = createHash('sha1').update(Buffer.concat([ns, Buffer.from(name, 'utf8')])).digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const out = fileURLToPath(new URL('../apps/mobile/assets/data/hevy-exercises.json', import.meta.url));
const pageSize = 100;
const templates = [];

for (let page = 1; ; page++) {
  const url = `https://api.hevyapp.com/v1/exercise_templates?page=${page}&pageSize=${pageSize}`;
  const res = await fetch(url, { headers: { 'api-key': apiKey, accept: 'application/json' } });
  if (res.status === 404 && page > 1) break; // past the last page
  if (!res.ok) {
    console.error(`Hevy API returned ${res.status} on page ${page}. Check that the key is valid and Hevy Pro is active.`);
    process.exit(1);
  }
  const body = await res.json();
  templates.push(...(body.exercise_templates ?? []));
  if (page >= (body.page_count ?? page)) break;
}

const exercises = templates
  .filter((t) => !t.is_custom)
  .map((t) => ({
    uuid: uuidV5(`hevy:${t.id}`),
    id: t.id,
    title: t.title,
    type: t.type,
    primary_muscle_group: t.primary_muscle_group ?? null,
    secondary_muscle_groups: t.secondary_muscle_groups ?? [],
    equipment: t.equipment ?? null,
  }))
  .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id));

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(exercises, null, 2)}\n`);

const types = [...new Set(exercises.map((e) => e.type))].sort();
console.log(`Wrote ${exercises.length} exercises to apps/mobile/assets/data/hevy-exercises.json`);
console.log(`Exercise types: ${types.join(', ')}`);
