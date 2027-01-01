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
  Look: 'writable',
  Prefs: 'writable',
  Keys: 'writable',
  markSettings: 'writable',
  Win: 'writable',
  Topbar: 'writable',
  LabLink: 'writable',
  fade: 'writable',
  Highlight: 'writable',
  Colors: 'writable',
  store: 'writable',
  I18n: 'writable',
  LANGUAGE: 'writable',
  tr: 'writable',
  Policy: 'writable',
  Share: 'writable',
  module: 'writable',
};

const LAB =
  `App Auto Blocks CROSS Cases Chat Conf Doc Figs Files reopened Flab Shelf Pick Fit Formula Board Rows Marks Link Share Hello Keypad HL BIN GRAPHS GREEK HOMEWORK IDEAS Keep Labs Matrix Model PAL Painter Proof SOLIDS Answer Scene
  Tex TexDoc applyConf ask$ copy dirty draftLab $ drawEditor esc lab letter measure menu net onLook rich selected setConf show texHtml toast touch uid V3 under
  ticks clamp keyName`.split(/\s+/);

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
          varsIgnorePattern:
            '^(AI|Colors|Equations|Figures|Gpu|Highlight|I18n|LANGUAGE|Lib|Local|Outline|Prompt|Settings|Theme|Look|Prefs|Keys|Win|markSettings|LabLink|Share|Hello|Policy|fade|store|tr)$',
        },
      ],
    },
  },
  {
    files: ['src/**', 'test/**'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser, Fermat: 'readonly' } },
  },
  {
    files: ['test/app.test.js', 'test/lab.test.js', 'test/packaged.js'],
    languageOptions: {
      globals: {
        App: 'readonly',
        Colors: 'readonly',
        Figures: 'readonly',
        Theme: 'readonly',
        Chat: 'readonly',
        Formula: 'readonly',
        Link: 'readonly',
        Prefs: 'readonly',
        Rows: 'readonly',
        Gpu: 'readonly',
        Matrix: 'readonly',
        Model: 'readonly',
        Painter: 'readonly',
        Settings: 'readonly',
        uid: 'readonly',
      },
    },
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
    files: ['app/lab/**'],
    /* every script of the Lab can use what the ones before it define */
    languageOptions: { globals: Object.fromEntries(LAB.map((name) => [name, 'writable'])) },
    rules: {
      'no-unused-vars': ['error', { vars: 'local', caughtErrors: 'none' }],
      'no-irregular-whitespace': 'off',
      'no-useless-assignment': 'off',
    },
  },
  /* the settings window can ask the Lab to save, and to clear its chats */
  { files: ['app/settings-more.js', 'app/share.js'], languageOptions: { globals: { App: 'readonly', toast: 'readonly' } } },
  {
    files: ['app/tutorial/**'],
    languageOptions: {
      globals: { ...Object.fromEntries([...LAB, 'Practice', 'Tutorial'].map((name) => [name, 'writable'])), Fermat: 'writable' },
    },
    rules: { 'no-unused-vars': ['error', { vars: 'local', caughtErrors: 'none' }] },
  },
  { files: ['test/tutorial.test.js'], languageOptions: { globals: { Tutorial: 'readonly', Practice: 'readonly', App: 'readonly' } } },
  { files: ['site/**'], languageOptions: { globals: globals.browser } },
  { files: ['server/**'], languageOptions: { globals: globals.node } },
  { files: ['app/**/*.mjs'], languageOptions: { sourceType: 'module' } },
  { files: ['app/**', 'prototype/**'], rules: { 'no-redeclare': 'off' } },
];
