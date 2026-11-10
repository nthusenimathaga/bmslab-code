const units: Record<string, number> = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 }

/** Read a size limit: a number of bytes, or text such as "10MB" or "500 KB". Null when it cannot be read. */
export function parseSize(size: number | string): number | null {
  if (typeof size === 'number') return Number.isFinite(size) && size >= 0 ? size : null
  const match = /^(\d+(?:[.,]\d+)?)\s*(B|KB|MB|GB)$/i.exec(size.trim())
  if (!match) return null
  return Math.round(Number(match[1]!.replace(',', '.')) * units[match[2]!.toUpperCase()]!)
}

/** A size for people to read: 340 KB, 2,4 MB. At most one decimal, with the comma South Africa uses. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`
  const [amount, unit] =
    bytes < 1024 ** 2 ? [bytes / 1024, 'KB'] : bytes < 1024 ** 3 ? [bytes / 1024 ** 2, 'MB'] : [bytes / 1024 ** 3, 'GB']
  const rounded = Math.round(amount * 10) / 10
  return `${String(rounded).replace('.', ',')} ${unit}`
}

type FileFacts = { name: string; type: string; size: number }

/**
 * Whether a file matches an `accept` list as a file input understands it:
 * extensions (.pdf), exact types (application/pdf) and whole families (image/*).
 */
export function acceptsFile(file: Pick<FileFacts, 'name' | 'type'>, accept: string): boolean {
  const rules = accept
    .split(',')
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean)
  if (rules.length === 0) return true
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return rules.some((rule) => {
    if (rule.startsWith('.')) return name.endsWith(rule)
    if (rule.endsWith('/*')) return type.startsWith(rule.slice(0, -1))
    return type === rule
  })
}

/** Why a file cannot be taken, in plain words. Null when it is fine. */
export function fileProblem(file: FileFacts, accept?: string, maxBytes?: number | null): string | null {
  if (accept && !acceptsFile(file, accept)) return `${file.name} is not a type of file that can be added here.`
  if (maxBytes != null && file.size > maxBytes) return `${file.name} is too big. The limit is ${formatSize(maxBytes)}.`
  return null
}
