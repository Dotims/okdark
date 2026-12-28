import js from '@eslint/js';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const domGlobals = [
  'window',
  'document',
  'chrome',
  'browser',
  'self',
  'globalThis',
  'CSS',
  'location',
  'navigator',
  'getComputedStyle',
];

export default tseslint.config(
  {
    ignores: [
      '.output',
      '.wxt',
      'node_modules',
      'research',
      'harness/out',
      'tests/fixtures',
      'playwright-report',
      'test-results',
    ],
  },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  { files: ['**/*.{ts,tsx}'], languageOptions: { globals: { ...globals.browser } } },
  {
    files: ['**/*.{js,mjs}', 'tests/**', '*.config.*'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  { files: ['**/*.tsx'], ...reactHooks.configs.flat.recommended },
  {
    files: ['src/core/**'],
    languageOptions: {
      globals: Object.fromEntries(Object.keys(globals.browser).map((k) => [k, 'off'])),
    },
    rules: {
      'no-undef': 'error',
      'no-restricted-globals': [
        'error',
        ...domGlobals.map((name) => ({
          name,
          message: 'src/core has no DOM and no extension API (product rule 5).',
        })),
      ],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/engine/**', '**/background/**', '**/ui/**', 'wxt', 'wxt/*', 'react*'],
              message: 'src/core imports nothing outside src/core.',
            },
          ],
        },
      ],
    },
  },
);
