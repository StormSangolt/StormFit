// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'drizzle/*', '.expo/*'],
  },
  {
    // Log through @/lib/log, never console directly.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/**/__tests__/**'],
    rules: { 'no-console': 'error' },
  },
  {
    // Route pushes go through safePush (@/lib/navigation) so rapid taps never stack duplicate screens (#401).
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/lib/navigation.ts', 'src/**/__tests__/**'],
    rules: {
      'no-restricted-properties': [
        'error',
        {
          object: 'router',
          property: 'push',
          message: "Use safePush from '@/lib/navigation' instead of router.push() so rapid taps cannot stack duplicate screens.",
        },
      ],
    },
  },
  {
    // Modules may only be used through their public index.ts.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/modules/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/modules/*/*'],
              message: "Import from the module's public index (e.g. '@/modules/auth'), not its internals.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/modules/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/modules/*/*', '../../*', '../../../*'],
              message:
                "Another module may only be used through its public index (e.g. '@/modules/auth'). Inside a module, use relative imports.",
            },
          ],
        },
      ],
    },
  },
  {
    // Top-level files inside a module cannot traverse up one level (`../*`) into a sibling module.
    files: ['src/modules/*/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/modules/*/*', '../*', '../../*', '../../../*'],
              message:
                "Another module may only be used through its public index (e.g. '@/modules/auth'). Inside a module, use relative imports.",
            },
          ],
        },
      ],
    },
  },
  {
    // Colours live in lib/theme.ts. No hex or rgb(a) literals in app code.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/lib/theme.ts', 'src/**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "Literal[value=/^#[0-9a-fA-F]{3,8}$/], Literal[value=/^rgba?\\(/i]",
          message: 'Use a colour token from useTheme() (lib/theme.ts) instead of a hex or rgb(a) literal.',
        },
        {
          selector: "TemplateElement[value.raw=/^#[0-9a-fA-F]{3,8}$/]",
          message: 'Use a colour token from useTheme() (lib/theme.ts) instead of a hex literal.',
        },
      ],
    },
  },
]);
