import { defineConfig } from 'tsup'

// One self-contained file, so the image needs no node_modules.
export default defineConfig({
  entry: { main: 'src/main.ts' },
  format: 'cjs',
  platform: 'node',
  target: 'node24',
  noExternal: [/.*/],
  clean: true,
})
