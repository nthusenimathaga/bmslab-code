/**
 * Looks for keys and tokens written into code. Apps never need one: provider keys
 * stay on the platform and reach the outside world through the gateway.
 */

type Rule = { name: string; pattern: RegExp }

const rules: Rule[] = [
  { name: 'Private key', pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/ },
  { name: 'AWS access key', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'Payment or API secret key', pattern: /\b[sr]k_(?:live|test)_[0-9A-Za-z]{10,}/ },
  { name: 'Anthropic API key', pattern: /\bsk-ant-[0-9A-Za-z_-]{20,}/ },
  { name: 'Resend API key', pattern: /\bre_[0-9A-Za-z]{8,}_[0-9A-Za-z]{16,}/ },
  { name: 'GitHub token', pattern: /\b(?:gh[pousr]_[0-9A-Za-z]{36,}|github_pat_[0-9A-Za-z_]{40,})/ },
  { name: 'Slack token', pattern: /\bxox[abprs]-[0-9A-Za-z-]{10,}/ },
  { name: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'Storage access key', pattern: /\bGK[0-9a-f]{24}\b/ },
  { name: 'JSON web token', pattern: /\beyJ[0-9A-Za-z_-]{10,}\.eyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{10,}/ },
  { name: 'Password in a connection string', pattern: /\b[a-z][a-z0-9+]*:\/\/[^\s:/@'"`]+:[^\s@'"`${}]{6,}@/i },
  {
    name: 'Hard-coded secret',
    pattern: /(?:secret|token|password|passphrase|api[_-]?key|private[_-]?key)["']?\s*[:=]\s*["'`][0-9A-Za-z+/=_-]{20,}["'`]/i,
  },
]

export type SecretFinding = { file: string; line: number; rule: string }

/** Scan one file's text. Findings name the rule and the line, never the secret. */
export function scanText(file: string, text: string): SecretFinding[] {
  const findings: SecretFinding[] = []
  text.split('\n').forEach((line, index) => {
    for (const rule of rules) {
      if (rule.pattern.test(line)) findings.push({ file, line: index + 1, rule: rule.name })
    }
  })
  return findings
}
