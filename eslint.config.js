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
  // The website's one script runs in the browser.
  {
    files: ['apps/site/**/*.js'],
    languageOptions: {
      globals: { document: 'readonly', window: 'readonly', matchMedia: 'readonly', IntersectionObserver: 'readonly', fetch: 'readonly', FileReader: 'readonly' },
    },
  },
)
