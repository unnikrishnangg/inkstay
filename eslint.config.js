// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/coverage/**', '**/node_modules/**', 'fixtures/**/*.pdf'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    // Promise mistakes need type information to see: a promise left to fail unnoticed, or an
    // async function where a plain callback is expected. A deliberate `void` stays allowed.
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        project: [
          './apps/web/tsconfig.json',
          './apps/web/tsconfig.node.json',
          './packages/core/tsconfig.json',
          './packages/core/tsconfig.test.json',
          './e2e/tsconfig.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': [
        'error',
        { checksVoidReturn: { attributes: false } },
      ],
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ...reactHooks.configs.flat.recommended,
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    // @inkstay/core must stay UI-free so it runs in a worker and in Node.
    // The compiler already refuses DOM globals there (no "DOM" lib); this blocks UI imports.
    files: ['packages/core/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@cantoo/pdf-lib',
              message: "Import from './pdf-lib' so the library stays swappable (docs/adr/0002).",
            },
            {
              name: 'pdf-lib',
              message: "Import from './pdf-lib' so the library stays swappable (docs/adr/0002).",
            },
          ],
          patterns: [
            {
              group: ['react', 'react-*', 'react/*', '@inkstay/web', 'pdfjs-dist', 'pdfjs-dist/*'],
              message: '@inkstay/core must not depend on UI or rendering code.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/core/src/pdf-lib.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  prettier,
);
