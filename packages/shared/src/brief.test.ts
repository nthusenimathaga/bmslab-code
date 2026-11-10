import { describe, expect, it } from 'vitest'
import { checklist, completeBrief, emptyBrief, missing, parseItems, parseUsers, setBriefField } from './brief'

const blank = () => emptyBrief({ name: "Lerato's Hair Studio", type: 'Hair and beauty', town: 'Soshanguve' })

describe('checklist', () => {
  it('starts with only the business known', () => {
    expect(checklist(blank()).map((i) => i.label)).toEqual(['Business', 'Goal', 'Users', 'What it does', 'Payments', 'Messages'])
    expect(missing(blank()).map((i) => i.key)).toEqual(['goal', 'users', 'features', 'payments', 'messages'])
  })

  it('counts "none" as an answer', () => {
    let brief = setBriefField(blank(), 'services.sms', 'none')
    brief = setBriefField(brief, 'services.email', 'none')
    expect(checklist(brief).find((i) => i.key === 'messages')?.value).toBe('No messages')
  })
})

describe('setBriefField', () => {
  it('reads users, features and rules one per line', () => {
    let brief = setBriefField(blank(), 'users', 'Buyers: reserve a fish and pay\nbreeder: lists fish and marks them sold')
    brief = setBriefField(brief, 'features', '- Fish catalogue: Every fish for sale with photos, size and price\n- Reserve a fish: A buyer holds one fish for 48 hours')
    brief = setBriefField(brief, 'rules', 'Hold: A reservation lapses after 48 hours without payment')
    brief = setBriefField(brief, 'tables', 'Fish, Buyers, Reservations')
    expect(brief.users).toEqual([
      { role: 'Buyers', does: 'reserve a fish and pay' },
      { role: 'Breeder', does: 'lists fish and marks them sold' },
    ])
    expect(brief.features).toEqual([
      { name: 'Fish catalogue', detail: 'Every fish for sale with photos, size and price' },
      { name: 'Reserve a fish', detail: 'A buyer holds one fish for 48 hours' },
    ])
    expect(brief.rules).toEqual([{ name: 'Hold', detail: 'A reservation lapses after 48 hours without payment' }])
    expect(brief.tables).toEqual(['Fish', 'Buyers', 'Reservations'])
  })

  it('takes "none" for a business with no rules', () => {
    const brief = setBriefField({ ...blank(), rules: [{ name: 'Old', detail: 'rule' }] }, 'rules', 'none')
    expect(brief.rules).toEqual([])
  })

  it('refuses a value that does not fit, naming the field', () => {
    expect(() => setBriefField(blank(), 'services.payments', 'stripe')).toThrow(/services.payments/)
    expect(() => setBriefField(blank(), 'appName', 'x'.repeat(61))).toThrow(/appName/)
  })

  it('accepts a list of roles without descriptions, and a line with no name', () => {
    expect(parseUsers('clients, stylists and owner').map((u) => u.role)).toEqual(['Clients', 'Stylists', 'Owner'])
    expect(parseItems('Buyers get a WhatsApp link to pay')).toEqual([
      { name: 'Buyers get a WhatsApp link to pay', detail: 'Buyers get a WhatsApp link to pay' },
    ])
  })
})

describe('names', () => {
  it('gives a brief with no name a working one', () => {
    expect(completeBrief(blank()).appName).toBe('Lerato App')
  })
})
