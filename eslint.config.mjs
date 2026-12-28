import js from '@eslint/js';
import globals from 'globals';

const page = {
  Fermat: 'readonly',
  Gpu: 'writable',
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

const LAB =
  `App Auto Blocks CROSS Cases Chat Conf Doc Figs Files Fit Formula GRAPHS GREEK HOMEWORK IDEAS Keep Labs Model PAL Painter Plan Proof SOLIDS Answer Scene
  Tex TexDoc applyConf ask$ copy dirty draftLab $ drawEditor esc lab letter measure menu net onLook rich selected setConf show texHtml toast touch uid V3 under
  ticks clamp`.split(/\s+/);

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
          varsIgnorePattern: '^(AI|Colors|Equations|Figures|Gpu|Highlight|Lib|Local|Outline|Prompt|Settings|Theme|store)$',
        },
      ],
    },
  },
  {
    files: ['src/**', 'test/**'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser, Fermat: 'readonly' } },
  },
  {
    files: ['test/lab.test.js', 'test/packaged.js'],
    languageOptions: { globals: { Gpu: 'readonly', Model: 'readonly', Painter: 'readonly', Settings: 'readonly', uid: 'readonly' } },
  },
  { files: ['scripts/**'], languageOptions: { globals: globals.node } },
  {
    files: ['app/**', 'prototype/**'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.browser, ...page, pdfjsLib: 'readonly', katex: 'readonly', MathfieldElement: 'readonly' },
    },
  },
  {
    files: ['app/lab/**', 'app/start.js'],
    /* every script of the Lab can use what the ones before it define */
    languageOptions: { globals: Object.fromEntries(LAB.map((name) => [name, 'writable'])) },
    rules: {
      'no-unused-vars': ['error', { vars: 'local', caughtErrors: 'none' }],
      'no-irregular-whitespace': 'off',
      'no-useless-assignment': 'off',
    },
  },
  { files: ['site/**'], languageOptions: { globals: globals.browser } },
  { files: ['app/**/*.mjs'], languageOptions: { sourceType: 'module' } },
  { files: ['app/**', 'prototype/**'], rules: { 'no-redeclare': 'off' } },
];
