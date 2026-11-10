import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  { ignores: ['**/dist/**', '**/.output/**', '**/.nitro/**', '**/.tanstack/**', '**/routeTree.gen.ts', '**/migrations/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
)
