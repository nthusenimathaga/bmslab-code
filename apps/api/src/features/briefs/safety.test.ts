import { emptyBrief, type Brief, type BriefMessage } from '@bms/shared/brief'
import { describe, expect, it } from 'vitest'
import { checkBrief } from './safety'

describe('the safety pre-check', () => {
  const brief = (goal: string): Brief => ({ ...emptyBrief({ name: 'Test', type: null, town: null }), goal })

  it('lets an ordinary business through', () => {
    expect(checkBrief(brief('Clients book a stylist online and pay a deposit'))).toEqual([])
    expect(checkBrief(brief('Quotes and invoices for my plumbing business, with a nail gun hire list'))).toEqual([])
  })

  it('stops lending, and says what is needed', () => {
    const [hit] = checkBrief(brief('Track the cash loans I give to people in my area'))
    expect(hit?.rule).toBe('credit')
    expect(hit?.reason).toMatch(/National Credit Regulator/)
    expect(hit?.evidence).toMatch(/loans/)
  })

  it('reads what the owner said in the chat as well', () => {
    const said: BriefMessage[] = [{ role: 'user', text: 'People place bets on soccer matches' }]
    expect(checkBrief(brief('A club app'), said).map((h) => h.rule)).toEqual(['gambling'])
  })
})
