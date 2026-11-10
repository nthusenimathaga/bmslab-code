import js from '@eslint/js'
import { kitConfig } from '@app/ui/eslint'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  // The kit and the SDK are the platform's code; they are checked there.
  { ignores: ['**/node_modules/**', '.bundle/**', '.gates/**', 'packages/ui/**', 'packages/sdk/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
  ...kitConfig(),
)
