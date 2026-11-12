import { describe, expect, it } from 'vitest'
import { draftNotice } from './notice'

const manifest = (capabilities: string[]) => ({ capabilities }) as never

describe('the first privacy notice', () => {
  it('names the business and how to reach it', () => {
    const notice = draftNotice({ business: "Lerato's Hair Studio", town: 'Soshanguve', phone: '+27825550142', manifest: null })
    expect(notice).toContain("Lerato's Hair Studio, Soshanguve. You can reach us on 082 555 0142.")
    expect(notice).toContain('Information Regulator')
  })

  it('says only what the app does', () => {
    const plain = draftNotice({ business: 'Shop', town: null, phone: null, manifest: manifest([]) })
    expect(plain).not.toContain('PayFast')
    expect(plain).toContain('We do not use your details for advertising.')
    const full = draftNotice({ business: 'Shop', town: null, phone: null, manifest: manifest(['auth', 'sms', 'payments', 'storage', 'marketing']) })
    expect(full).toContain('PayFast')
    expect(full).toContain('tell you about it by SMS')
    expect(full).toContain('only to people who agreed')
    expect(full).toContain('Sign in and use the buttons on this page')
  })
})
