import js from '@eslint/js';
import globals from 'globals';

const page = {
  Fermat: 'readonly',
  AI: 'writable',
  Figures: 'writable',
  Lib: 'writable',
  Local: 'writable',
  Equations: 'writable',
  Outline: 'writable',
  Prompt: 'writable',
  Settings: 'writable',
  Theme: 'writable',
  Highlight: 'writable',
  Colors: 'writable',
  store: 'writable',
};

export default [
  { ignores: ['app/vendor/', 'dist/'] },
  js.configs.recommended,
  {
    rules: {
      'no-empty': 'off',
      'no-control-regex': 'off',
      'no-unused-vars': [
        'error',
        {
          caughtErrors: 'none',
          varsIgnorePattern: '^(AI|Colors|Equations|Figures|Highlight|Lib|Local|Outline|Prompt|Settings|Theme|store)$',
        },
      ],
    },
  },
  {
    files: ['src/**', 'test/**'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser, Fermat: 'readonly' } },
  },
  { files: ['scripts/**'], languageOptions: { globals: globals.node } },
  {
    files: ['app/**', 'prototype/**'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, ...page, pdfjsLib: 'readonly', katex: 'readonly', MathfieldElement: 'readonly' },
    },
  },
  { files: ['site/**'], languageOptions: { globals: globals.browser } },
  { files: ['app/**/*.mjs'], languageOptions: { sourceType: 'module' } },
  { files: ['app/**', 'prototype/**'], rules: { 'no-redeclare': 'off' } },
];
