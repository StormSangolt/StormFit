import 'i18next';

import type { defaultNS, resources } from './resources';

// English is the source of truth for key types; the CI check makes sure
// Norwegian has exactly the same keys.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: typeof defaultNS;
    resources: (typeof resources)['en'];
  }
}
