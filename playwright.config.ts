import { defineConfig } from '@playwright/test'

// End-to-end checks run against the local cluster (`make up` first).
// They use the Chrome already on this machine, which resolves *.localhost by itself.
export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL: process.env.STUDIO_URL ?? 'https://build.bmslab.localhost',
    channel: 'chrome',
    ignoreHTTPSErrors: true,
  },
})
