import { readdir } from 'node:fs/promises'
import { join, relative } from 'node:path'

/** The parts of an app that its builder writes. Everything else comes from the template and is locked. */
export const writablePaths = ['apps/web', 'apps/server', 'packages/schema', 'packages/shared', 'tests', 'manifest.json']

const skip = new Set(['node_modules', 'dist', '.bundle', '.gates', '.git'])

/** Every file under the writable paths, as paths relative to the app. */
export async function appFiles(appDir: string): Promise<string[]> {
  const found: string[] = []
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (skip.has(entry.name)) continue
      const path = join(dir, entry.name)
      if (entry.isDirectory()) await walk(path)
      else found.push(relative(appDir, path))
    }
  }
  for (const path of writablePaths) {
    if (path.includes('.')) found.push(path)
    else await walk(join(appDir, path))
  }
  return found.sort()
}
