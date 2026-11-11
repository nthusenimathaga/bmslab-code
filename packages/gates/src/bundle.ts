import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'esbuild'
import { exec } from './exec'

/**
 * Build a version's bundle into <app>/.bundle:
 *   web/               the web app as static files
 *   web-test/          the same, with each element marked with where it is written, for the
 *                      studio's Test preview
 *   server/index.cjs   the server's routes and everything they import, in one file
 *   manifest.json
 *   schema.sql         the database schema this version expects
 */
export async function buildBundle(appDir: string, schemaSql: string): Promise<{ ok: boolean; output: string }> {
  const out = join(appDir, '.bundle')
  await rm(out, { recursive: true, force: true })
  await mkdir(join(out, 'server'), { recursive: true })

  const vite = (folder: string, env?: Record<string, string>) =>
    exec('pnpm', ['exec', 'vite', 'build', '--outDir', join(out, folder), '--emptyOutDir'], { cwd: appDir, env })
  const web = await vite('web')
  if (web.code !== 0) return { ok: false, output: web.output }
  const tagged = await vite('web-test', { BMS_SOURCE_TAGS: '1' })
  if (tagged.code !== 0) return { ok: false, output: tagged.output }

  try {
    await build({
      absWorkingDir: appDir,
      entryPoints: ['apps/server/src/index.ts'],
      outfile: join(out, 'server/index.cjs'),
      bundle: true,
      platform: 'node',
      target: 'node24',
      format: 'cjs',
      // An optional native add-on of the Postgres driver; the pure JavaScript driver is used.
      external: ['pg-native'],
      logLevel: 'silent',
    })
  } catch (err) {
    return { ok: false, output: (err as Error).message }
  }

  await copyFile(join(appDir, 'manifest.json'), join(out, 'manifest.json'))
  await writeFile(join(out, 'schema.sql'), schemaSql)
  return { ok: true, output: '' }
}
