import { describe, expect, it } from 'vitest'
import { scanText } from './secret-scan'

const rulesFor = (text: string) => scanText('x.ts', text).map((f) => f.rule)

describe('scanText', () => {
  it('finds provider keys', () => {
    expect(rulesFor(`const k = 'sk_live_4eC39HqLyjWDarjtT1zdp7dc'`)).toContain('Payment or API secret key')
    expect(rulesFor(`key: "AKIAIOSFODNN7EXAMPLE"`)).toContain('AWS access key')
    expect(rulesFor(`"sk-ant-api03-abcdefghijklmnopqrstuvwxyz"`)).toContain('Anthropic API key')
    expect(rulesFor('ghp_abcdefghijklmnopqrstuvwxyz0123456789')).toContain('GitHub token')
    expect(rulesFor('-----BEGIN RSA PRIVATE KEY-----')).toContain('Private key')
  })

  it('finds a password inside a connection string', () => {
    expect(rulesFor(`const url = 'postgres://app:hunter2hunter2@db:5432/app'`)).toContain('Password in a connection string')
  })

  it('finds a long literal assigned to a secret-sounding name', () => {
    expect(rulesFor(`const apiKey = "9f8a7b6c5d4e3f2a1b0c9d8e7f6a5b4c"`)).toContain('Hard-coded secret')
    expect(rulesFor(`{ "webhook_secret": "whsec9f8a7b6c5d4e3f2a1b0c9d8e" }`)).toContain('Hard-coded secret')
  })

  it('reports the line and never the value', () => {
    const [finding] = scanText('apps/server/src/pay.ts', `// pay\nconst k = 'sk_test_4eC39HqLyjWDarjtT1zdp7dc'`)
    expect(finding).toEqual({ file: 'apps/server/src/pay.ts', line: 2, rule: 'Payment or API secret key' })
  })

  it('leaves ordinary code alone', () => {
    const code = [
      `const password = req.body.password`,
      `const token = randomBytes(32).toString('base64url')`,
      `await fetch('https://api.example.com/v1/things')`,
      `const url = process.env.DATABASE_URL`,
      `<Input label="Password" type="password" />`,
      `const message = 'Your sign-in code is 123456'`,
      'const link = `https://${host}/reset?token=${token}`',
    ].join('\n')
    expect(scanText('x.ts', code)).toEqual([])
  })
})
