// Names that would pass for part of the platform, or for a bank or tax office.
const reserved = new Set([
  'admin', 'api', 'app', 'apps', 'auth', 'billing', 'bmslab', 'build', 'cdn', 'help', 'login', 'mail',
  'preview', 'static', 'status', 'studio', 'support', 'www',
  'absa', 'africanbank', 'capitec', 'discovery', 'fnb', 'nedbank', 'payfast', 'paystack', 'sars',
  'standardbank', 'tymebank', 'yoco',
])

/** Why a name cannot be an app's address, or null when it can. */
export function slugProblem(slug: string): string | null {
  if (!/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/.test(slug)) {
    return 'Use 3 to 40 lowercase letters, digits and dashes, starting with a letter.'
  }
  if (slug.includes('--')) return 'Do not put two dashes together.'
  if (reserved.has(slug) || reserved.has(slug.replace(/-/g, ''))) return 'That name is reserved.'
  return null
}
