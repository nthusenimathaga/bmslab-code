import { execFile } from 'node:child_process'
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { syncApp } from '@bms/gates'
import { writableFolders } from './guards'

/**
 * The app's code inside the sandbox. It arrives as a git bundle and leaves as one; in between
 * it is an ordinary checkout that the locked parts of the template are laid over.
 */

const run = promisify(execFile)
const WIP = 'work in progress'
// The repo holds what the builder writes, plus the lockfile that proves what was installed.
const TRACKED = [...writableFolders, 'manifest.json', 'pnpm-lock.yaml', '.gitignore']
const IGNORE = `# Laid over the app from the template at every build. Never edited here.
/package.json
/pnpm-workspace.yaml
/tsconfig.json
/vite.config.ts
/vitest.config.ts
/eslint.config.js
/.npmrc
/packages/ui/
/packages/sdk/
/.claude/

node_modules/
.bundle/
.gates/
`

const exists = (path: string) => stat(path).then(() => true, () => false)

export function createWorkspace(appDir: string, options: { registryUrl?: string; skillsDir?: string }) {
  const git = async (...args: string[]) => (await run('git', args, { cwd: appDir, maxBuffer: 64 * 1024 * 1024 })).stdout.trim()
  const pnpm = (...args: string[]) => run('pnpm', args, { cwd: appDir, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, CI: 'true' } })

  /**
   * Bring the packages in line with the package.json files. Most builds change no dependency,
   * and then nothing leaves the sandbox; only a changed package.json is resolved again, which
   * refreshes the lockfile and may fetch from the package mirror.
   */
  async function install() {
    const unchanged = await pnpm('install', '--frozen-lockfile', '--offline', '--ignore-scripts').then(() => true, () => false)
    if (unchanged) return
    await pnpm('install', '--prefer-offline', '--ignore-scripts', '--no-frozen-lockfile').catch((err: { stdout?: string; stderr?: string }) => {
      throw new Error(`Could not install the app's packages:\n${`${err.stdout ?? ''}\n${err.stderr ?? ''}`.trim().slice(-3000)}`)
    })
  }

  return {
    appDir,
    git,
    install,

    /**
     * Lay out the app: its repo (from the bundle, or new), the template's locked parts on top,
     * the builder's skills, and its packages. Work a paused run left behind comes back uncommitted.
     */
    async prepare(bundle: Buffer | null) {
      await mkdir(appDir, { recursive: true })
      if (!(await exists(join(appDir, '.git')))) {
        await git('init', '--quiet', '--initial-branch', 'main')
        await git('config', 'user.name', 'BMS Lab builder')
        await git('config', 'user.email', 'builder@bmslab.co.za')
      }
      if (bundle) {
        const file = join(tmpdir(), 'code.bundle')
        await writeFile(file, bundle)
        await git('fetch', '--quiet', file, 'main')
        // The folders the builder writes are replaced by the repo's; the template's parts stay.
        for (const path of TRACKED) await rm(join(appDir, path), { recursive: true, force: true })
        await git('reset', '--quiet', '--hard', 'FETCH_HEAD')
        // Work a paused run saved comes back as uncommitted changes, so a version stays one commit.
        if ((await git('log', '-1', '--format=%s')) === WIP) {
          const first = !(await git('rev-list', '--parents', '-1', 'HEAD')).includes(' ')
          await (first ? git('update-ref', '-d', 'HEAD') : git('reset', '--quiet', '--mixed', 'HEAD~1'))
        }
        await rm(file, { force: true })
      }
      await syncApp(appDir)
      await writeFile(join(appDir, '.gitignore'), IGNORE)
      if (options.registryUrl) await writeFile(join(appDir, '.npmrc'), `registry=${options.registryUrl}\n`)
      if (options.skillsDir) {
        await rm(join(appDir, '.claude/skills'), { recursive: true, force: true })
        await cp(options.skillsDir, join(appDir, '.claude/skills'), { recursive: true })
      }
      await install()
    },

    /** Replace the builder's folders, and the lockfile that goes with them, with what they held at an earlier commit. */
    async restore(commit: string) {
      const paths = TRACKED.filter((p) => p !== '.gitignore')
      for (const path of paths) await rm(join(appDir, path), { recursive: true, force: true })
      await git('checkout', commit, '--', ...paths)
      await install()
    },

    /** Give manifest.json this theme, leaving the rest of it as it is. */
    async setTheme(theme: Record<string, unknown>) {
      const file = join(appDir, 'manifest.json')
      const manifest = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>
      await writeFile(file, `${JSON.stringify({ ...manifest, theme }, null, 2)}\n`)
    },

    /** A fingerprint of the code as it stands, to tell whether anything changed between two moments. */
    async tree(): Promise<string> {
      await git('add', '--all')
      return git('write-tree')
    },

    /** Commit everything the builder changed. Returns the commit, or null when nothing changed. */
    async commit(message: string): Promise<string | null> {
      await git('add', '--all', '--', ...TRACKED.filter((p) => p !== '.gitignore'), '.gitignore')
      if (!(await git('status', '--porcelain'))) return null
      await git('commit', '--quiet', '-m', message)
      return git('rev-parse', 'HEAD')
    },

    /** Save unfinished work so another sandbox can pick it up. */
    async saveWork(): Promise<Buffer | null> {
      await git('add', '--all')
      await git('commit', '--quiet', '--allow-empty', '-m', WIP)
      return this.bundle()
    },

    /** The whole repo as one file. */
    async bundle(): Promise<Buffer | null> {
      if (!(await git('rev-parse', '--verify', '--quiet', 'HEAD').catch(() => ''))) return null
      const file = join(tmpdir(), 'out.bundle')
      await git('bundle', 'create', '--quiet', file, 'main')
      const bytes = await readFile(file)
      await rm(file, { force: true })
      return bytes
    },

    /** The built app (.bundle, made by the Build gate) as the archive a pod loads. */
    async builtApp(): Promise<Buffer> {
      const file = join(tmpdir(), 'app.tgz')
      await run('tar', ['-czf', file, '-C', join(appDir, '.bundle'), '.'])
      const bytes = await readFile(file)
      await rm(file, { force: true })
      return bytes
    },
  }
}

export type Workspace = ReturnType<typeof createWorkspace>
