import { defineConfig } from 'vitest/config'

// Tests run against a real, empty Postgres and a stand-in gateway, which the build gates
// provide. They share that one database, so files run one at a time.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'apps/**/*.test.{ts,tsx}', 'packages/{schema,shared}/**/*.test.ts'],
    fileParallelism: false,
  },
})
