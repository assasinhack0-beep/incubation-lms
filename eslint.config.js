import babelParser from '@babel/eslint-parser'

// Kept deliberately small: type checking is done by `tsc -b`; ESLint guards structure.
// (typescript-eslint does not support TypeScript 7 yet, so Babel parses the TSX syntax.)
export default [
  { ignores: ['dist', 'supabase', 'node_modules'] },
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: babelParser,
      parserOptions: {
        requireConfigFile: false,
        babelOptions: { babelrc: false, configFile: false, parserOpts: { plugins: ['typescript', 'jsx'] } },
      },
    },
  },
  {
    // Components stay small: UI split into presentational pieces, logic into hooks and services.
    files: ['src/**/*.tsx'],
    rules: { 'max-lines': ['error', { max: 200, skipBlankLines: true, skipComments: true }] },
  },
]
