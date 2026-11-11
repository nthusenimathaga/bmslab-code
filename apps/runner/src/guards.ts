import { isAbsolute, relative, resolve } from 'node:path'

/**
 * What the builder may touch, decided by code before any tool runs. The model proposes;
 * these rules, the deny rules and the build gates decide.
 */

/** The parts of an app its builder writes. Everything else comes from the template and is locked. */
export const writableFolders = ['apps/web', 'apps/server', 'packages/schema', 'packages/shared', 'tests']

const inside = (root: string, path: string) => {
  const rel = relative(root, resolve(root, path))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** Why a file may not be written, or null when it may. */
export function writeProblem(appDir: string, filePath: string): string | null {
  const path = resolve(appDir, filePath)
  const rel = relative(appDir, path)
  if (!inside(appDir, path)) return 'Only files inside the app can be written.'
  if (rel === 'manifest.json') return 'manifest.json changes only through the set_manifest tool, which checks it.'
  if (rel.split('/').some((part) => part === 'node_modules' || part.startsWith('.'))) return 'That folder is not part of the app’s code.'
  if (!writableFolders.some((folder) => rel.startsWith(`${folder}/`))) {
    return `That file is locked. You can write under ${writableFolders.join(', ')}.`
  }
  return null
}

/** Why a file may not be read, or null when it may: the app itself and nothing else on the machine. */
export function readProblem(appDir: string, filePath: string | undefined): string | null {
  return !filePath || inside(appDir, filePath) ? null : 'Only files inside the app can be read.'
}

// One plain command at a time: nothing that chains, redirects, substitutes or runs in the background.
const shellSyntax = /[;&|<>`$(){}\\\n]/

const packageName = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*(@[a-z0-9^~.*<>=| -]+)?$/i

const allowed: { pattern: RegExp; check?: (args: string[]) => boolean }[] = [
  // Installs come from the package mirror; the Dependencies gate decides which packages may stay.
  { pattern: /^pnpm install( --prefer-offline)?$/ },
  { pattern: /^pnpm (--filter \S+ )?add (-D )?(.+)$/, check: (args) => args.every((arg) => packageName.test(arg)) },
  { pattern: /^pnpm (--filter \S+ )?remove (.+)$/, check: (args) => args.every((arg) => packageName.test(arg)) },
  // Looking, never changing.
  { pattern: /^pnpm exec tsc --noEmit$/ },
  { pattern: /^pnpm exec eslint( [\w./-]+)*$/ },
  { pattern: /^pnpm exec vitest run( [\w./-]+)*$/ },
  { pattern: /^git (status|diff|log)( [\w./:~^-]+)*$/ },
  { pattern: /^(ls|cat|head|tail|wc|find|grep|pwd)( .*)?$/ },
]

/** Why a shell command may not run, or null when it may. */
export function shellProblem(command: string): string | null {
  const line = command.trim()
  if (shellSyntax.test(line)) return 'Run one plain command at a time, without pipes, redirects or substitutions.'
  if (/(^|[\s/])\.\.(\/|\s|$)/.test(line) || /\s\/(?!dev\/null)/.test(line)) return 'Commands may only look inside the app.'
  for (const rule of allowed) {
    const match = rule.pattern.exec(line)
    if (!match) continue
    if (rule.check && !rule.check((match.at(-1) ?? '').split(/\s+/).filter(Boolean))) break
    return null
  }
  return 'That command is not on the list. You can install packages with pnpm, run tsc, eslint or vitest through pnpm exec, and look at files. Use the run_checks tool to run every check.'
}
