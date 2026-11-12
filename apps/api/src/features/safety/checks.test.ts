import { describe, expect, it } from 'vitest'
import { checkVersion } from './checks'

const salon = 'Book your appointment. Pay your deposit by card on the next page. EFT: FNB cheque account 62000000000, reference your name.'

describe('the Safety check at publish', () => {
  it('lets an ordinary app through, bank details for an EFT included', () => {
    expect(checkVersion(['Lerato Bookings', "Lerato's Hair Studio", 'lerato-bookings.bmslab.site'], salon)).toEqual([])
  })

  it('stops a name that reads as a bank’s or SARS’s', () => {
    const [hit] = checkVersion(['Capitec Rewards', 'capitec-rewards.bmslab.site'], salon)
    expect(hit).toMatchObject({ rule: 'lookalike-name', severity: 'high', evidence: 'Capitec Rewards' })
    expect(checkVersion(['SARS eFiling refunds'], '')[0]).toMatchObject({ rule: 'lookalike-name' })
  })

  it('flags a page that asks the visitor to sign in to their bank', () => {
    const [hit] = checkVersion(['Quick Refunds'], 'Welcome. Your Standard Bank profile needs attention: verify your account to continue.')
    expect(hit).toMatchObject({ rule: 'lookalike-wording', severity: 'medium' })
    expect(hit!.evidence).toContain('verify your account')
  })

  it('stops a form that asks for a card’s security code or a banking PIN', () => {
    expect(checkVersion(['Shop'], 'label:"Card number"}),label:"CVV"')[0]).toMatchObject({ rule: 'credentials', severity: 'high' })
    expect(checkVersion(['Shop'], 'Enter your online banking password to pay')[0]).toMatchObject({ rule: 'credentials', severity: 'high' })
    expect(checkVersion(['Shop'], 'Type your card PIN')[0]).toMatchObject({ rule: 'credentials' })
  })

  it('does not mistake everyday words for a bank', () => {
    expect(checkVersion(['Absalom Plumbing'], 'Pin your location on the map. Sign in to book.')).toEqual([])
  })
})
