import js from '@eslint/js'
import tseslint from 'typescript-eslint'

// ESLint uses the configuration nearest to each file, so the app template
// and the component kit are checked with their own.
export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/.output/**',
      '**/.nitro/**',
      '**/.tanstack/**',
      '**/routeTree.gen.ts',
      '**/migrations/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
)
