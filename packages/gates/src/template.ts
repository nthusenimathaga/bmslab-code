import { cp, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writablePaths } from './files'

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url))
const templateDir = join(repoRoot, 'template')
const sdkDir = join(repoRoot, 'packages/sdk')

/**
 * The parts of an app that come from the platform and that its builder may not change:
 * the component kit, the toolchain and its configuration. The SDK is locked too, and is
 * copied from packages/sdk.
 */
export const lockedPaths = [
  'package.json',
  'tsconfig.json',
  'vite.config.ts',
  'vitest.config.ts',
  'eslint.config.js',
  'packages/ui',
]

const exists = (path: string) => stat(path).then(() => true, () => false)
const installed = (source: string) => basename(source) === 'node_modules'

// What stays in the platform's repo: the kit's own tests, its gallery and its lint setup.
const platformOnly = (source: string) =>
  /\.test\.tsx?$/.test(source) || ['gallery', 'eslint.config.js', 'tsconfig.json'].includes(basename(source))

/** Replace a locked folder with the platform's copy, leaving installed packages where they are. */
async function replaceFolder(from: string, to: string) {
  for (const entry of await readdir(to).catch(() => [])) {
    if (entry !== 'node_modules') await rm(join(to, entry), { recursive: true, force: true })
  }
  await cp(from, to, { recursive: true, filter: (source) => !installed(source) && !platformOnly(source) })
}

/**
 * Create an app from the template, or bring an existing app's locked parts up to date.
 * Locked paths are replaced; the parts the builder writes are only added when missing.
 */
export async function syncApp(appDir: string) {
  await mkdir(appDir, { recursive: true })

  for (const path of lockedPaths) {
    const from = join(templateDir, path)
    if ((await stat(from)).isDirectory()) await replaceFolder(from, join(appDir, path))
    else await cp(from, join(appDir, path))
  }
  await replaceFolder(sdkDir, join(appDir, 'packages/sdk'))

  await writeFile(join(appDir, 'pnpm-workspace.yaml'), 'packages:\n  - apps/*\n  - packages/*\n')

  for (const path of writablePaths) {
    if (!(await exists(join(appDir, path)))) {
      await cp(join(templateDir, path), join(appDir, path), { recursive: true, filter: (source) => !installed(source) })
    }
  }
}
