import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'app/vendor/', 'projekt-handbuch/', 'data/'] },
  js.configs.recommended,
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: {
      ecmaVersion: 2024,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }] },
  },
  {
    files: ['app/**/*.{js,mjs}'],
    languageOptions: {
      globals: { ...globals.browser, Vue: 'readonly', VueRouter: 'readonly' },
    },
  },
  { files: ['app/js/theme.js'], languageOptions: { sourceType: 'script' } },
];
