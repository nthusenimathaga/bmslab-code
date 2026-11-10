import { capabilityImports, type Capability, type Manifest } from '@platform/sdk/manifest'

const sdkImport = /import\s+(type\s+)?([^'";]*?)\s+from\s+['"]@platform\/sdk['"]/g

/**
 * The capabilities a source file uses, read from what it imports from @platform/sdk.
 * Each capability has one named import, so the import list is the whole story; an import
 * that hides it (a namespace import, or require) is reported as a problem instead.
 */
export function capabilitiesUsed(file: string, source: string): { used: Capability[]; problems: string[] } {
  const used = new Set<Capability>()
  const problems: string[] = []
  const byImport = new Map(Object.entries(capabilityImports).map(([capability, name]) => [name, capability as Capability]))

  for (const match of source.matchAll(sdkImport)) {
    const [, typeOnly, clause = ''] = match
    if (typeOnly) continue
    const named = /\{([^}]*)\}/.exec(clause)
    if (!named || clause.replace(named[0], '').trim().replace(/,$/, '')) {
      problems.push(`${file}: import from @platform/sdk by name, such as import { email } from '@platform/sdk'`)
      continue
    }
    for (const part of named[1]!.split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0]!
      if (name.startsWith('type ')) continue
      const capability = byImport.get(name)
      if (capability) used.add(capability)
    }
  }
  if (/require\(\s*['"]@platform\/sdk|import\(\s*['"]@platform\/sdk/.test(source)) {
    problems.push(`${file}: @platform/sdk must be imported with a plain import statement`)
  }
  return { used: [...used], problems }
}

/** Capabilities the code uses that the manifest does not declare. */
export function undeclared(manifest: Manifest, usedByFile: Map<string, Capability[]>): string[] {
  const problems: string[] = []
  for (const [file, used] of usedByFile) {
    for (const capability of used) {
      if (!manifest.capabilities.includes(capability)) {
        problems.push(`${file} uses "${capability}", which manifest.json does not list under capabilities`)
      }
    }
  }
  return problems
}
