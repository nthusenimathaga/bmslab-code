import { allowedPackages } from './allowlist'

type PackageJson = {
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

/**
 * Problems with one package.json: a package that is not on the allowlist, or one that
 * comes from somewhere other than the registry or this workspace.
 */
export function dependencyProblems(file: string, pkg: PackageJson): string[] {
  const problems: string[] = []
  for (const group of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const) {
    for (const [name, spec] of Object.entries(pkg[group] ?? {})) {
      if (!allowedPackages.has(name)) {
        problems.push(`${file}: "${name}" is not an allowed package`)
      } else if (!spec.startsWith('workspace:') && !/^[\^~]?\d+\.\d+\.\d+(-[\w.]+)?$/.test(spec)) {
        problems.push(`${file}: "${name}" must come from the registry by version, not "${spec}"`)
      }
    }
  }
  return problems
}
