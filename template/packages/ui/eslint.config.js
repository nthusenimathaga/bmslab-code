import js from '@eslint/js'
import tseslint from 'typescript-eslint'

// For the kit's own code, where it is developed. Apps do not lint the kit.
export default tseslint.config(
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { parserOptions: { tsconfigRootDir: import.meta.dirname } } },
)
