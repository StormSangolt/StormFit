// Regenerates expo-router's typed routes (apps/mobile/.expo/types/router.d.ts)
// without a dev server, so typecheck sees the current routes locally and in CI.
// `expo start` writes the same file; this keeps it fresh when the server is off.
//   node scripts/typed-routes.mjs   (run by `npm run typecheck` in apps/mobile)
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const mobile = fileURLToPath(new URL('../apps/mobile/', import.meta.url));
const require = createRequire(mobile);
// @expo/cli may be hoisted or nested under expo (npm ci in CI); resolve it via expo.
const cli = createRequire(require.resolve('expo/package.json')).resolve('@expo/cli/package.json');

// Typed routes run in Node without Metro, so the app root must be set explicitly,
// before the module loads (it reads the variable at require time).
process.env.EXPO_ROUTER_APP_ROOT = `${mobile}src/app`;
const typedRoutes = createRequire(cli)('@expo/router-server/build/typed-routes');
mkdirSync(`${mobile}.expo/types`, { recursive: true });
typedRoutes.regenerateDeclarations(`${mobile}.expo/types`, {});
