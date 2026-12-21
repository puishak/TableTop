import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

// §2.3: ALL file access goes through FileSystemProvider. Only src/providers/** (and test harnesses)
// may touch File System Access / OPFS APIs directly.
const fsAccessSelectors = [
  'getDirectory',
  'getDirectoryHandle',
  'getFileHandle',
  'createWritable',
  'createSyncAccessHandle',
  'removeEntry',
  'queryPermission',
  'requestPermission',
  'getAsFileSystemHandle',
].map((name) => ({
  selector: `MemberExpression[property.name='${name}']`,
  message: `File access must go through FileSystemProvider (src/providers). '${name}' is not allowed here.`,
}));
const fsTypeSelector = {
  selector:
    'TSTypeReference[typeName.name=/^FileSystem(Directory|File)?Handle$|^FileSystemWritableFileStream$/]',
  message: 'FS Access handle types are only allowed in src/providers.',
};
const fsGlobals = ['showDirectoryPicker', 'showOpenFilePicker', 'showSaveFilePicker'].map(
  (name) => ({
    name,
    message: 'File pickers are only allowed in src/providers.',
  }),
);

export default tseslint.config(
  { ignores: ['dist/', 'dist-harness/', 'node_modules/', 'test-results/', 'playwright-report/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.webextensions },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/providers/**'],
    rules: {
      'no-restricted-syntax': ['error', ...fsAccessSelectors, fsTypeSelector],
      'no-restricted-globals': ['error', ...fsGlobals],
    },
  },
  {
    files: ['scripts/**/*.mjs', '*.config.{js,ts}'],
    languageOptions: { globals: { ...globals.node } },
  },
  prettier,
);
