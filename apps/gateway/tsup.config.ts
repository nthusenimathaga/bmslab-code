import { defineConfig } from 'tsup'

// One self-contained file, so the image needs no node_modules.
export default defineConfig({
  entry: { server: 'src/server.ts' },
  format: 'cjs',
  platform: 'node',
  target: 'node24',
  noExternal: [/.*/],
  external: ['pg-native'],
  clean: true,
})
