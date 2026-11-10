import { defineConfig } from 'tsup'

// One self-contained file per entrypoint, so the image needs no node_modules.
export default defineConfig({
  entry: { server: 'src/server.ts', setup: 'src/setup.ts', ops: 'src/ops.ts' },
  format: 'cjs',
  platform: 'node',
  target: 'node24',
  noExternal: [/.*/],
  external: ['pg-native'],
  clean: true,
})
