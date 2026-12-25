// EAS build hook (`eas-build-pre-install` in apps/mobile/package.json): copies the
// Hevy exercise list from the EAS file variable HEVY_EXERCISES_JSON to
// apps/mobile/assets/data/hevy-exercises.json, so Metro bundles it instead of the
// starter list. The list is never committed; see docs/OPERATIONS.md.
// EAS file variables are limited to 32 KiB, so the variable may hold the list
// gzipped (`gzip -9 -c hevy-exercises.json`); it is unzipped here.
// With REQUIRE_HEVY_EXERCISES=1 a missing list fails the build instead of shipping
// the starter list. With STARTER_EXERCISES_ONLY=1 the build is for public download
// (#365): the list is left out even when it is available, and the build fails if it
// is already in place. The app then fetches the exercises after sign-in.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

export const TARGET = fileURLToPath(new URL('../apps/mobile/assets/data/hevy-exercises.json', import.meta.url));

function isExerciseList(value) {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((e) => e && typeof e.uuid === 'string' && typeof e.id === 'string' && typeof e.title === 'string')
  );
}

/** Returns { ok: true, message } or { ok: false, message }; copies the list when it is valid. */
export function installHevyExercises(env, target = TARGET) {
  if (env.STARTER_EXERCISES_ONLY === '1') {
    if (existsSync(target)) return { ok: false, message: `This build must not contain the Hevy list, but it exists: ${target}` };
    return { ok: true, message: 'Building with the starter list only.' };
  }
  const source = env.HEVY_EXERCISES_JSON;
  if (!source) {
    if (env.REQUIRE_HEVY_EXERCISES === '1') {
      return { ok: false, message: 'HEVY_EXERCISES_JSON is not set, but this profile requires the Hevy exercise list.' };
    }
    return { ok: true, message: 'HEVY_EXERCISES_JSON is not set; building with the starter list.' };
  }
  if (!existsSync(source)) return { ok: false, message: `HEVY_EXERCISES_JSON points to a missing file: ${source}` };
  let text;
  let list;
  try {
    const bytes = readFileSync(source);
    const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;
    text = (gzipped ? gunzipSync(bytes) : bytes).toString('utf8');
    list = JSON.parse(text);
  } catch {
    return { ok: false, message: 'HEVY_EXERCISES_JSON is not valid JSON (plain or gzipped).' };
  }
  if (!isExerciseList(list)) {
    return { ok: false, message: 'HEVY_EXERCISES_JSON is not a non-empty list of exercises (uuid, id, title).' };
  }
  writeFileSync(target, text);
  return { ok: true, message: `Installed ${list.length} Hevy exercises.` };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === join(process.argv[1])) {
  const result = installHevyExercises(process.env);
  console.log(`[eas-hevy-exercises] ${result.message}`);
  if (!result.ok) process.exit(1);
}
