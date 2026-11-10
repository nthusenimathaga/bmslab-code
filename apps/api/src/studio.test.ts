import { briefSchema, emptyBrief, missing, type Brief, type BriefMessage } from '@bms/shared/brief'
import { describe, expect, it } from 'vitest'
import { describeBrowser } from './account'
import { scriptedAgent } from './brief-agent'
import { nextReset, period } from './credits'
import { checkBrief } from './safety'

describe('the allowance month', () => {
  it('follows South African time, not UTC', () => {
    // 23:30 UTC on 31 October is already 01:30 on 1 November in Johannesburg.
    expect(period(new Date('2026-10-31T23:30:00Z'))).toBe('2026-11')
    expect(period(new Date('2026-10-31T21:30:00Z'))).toBe('2026-10')
  })

  it('resets on the 1st, across the year end too', () => {
    expect(nextReset(new Date('2026-11-10T08:00:00Z'))).toBe('2026-12-01')
    expect(nextReset(new Date('2026-12-10T08:00:00Z'))).toBe('2027-01-01')
  })
})

describe('describeBrowser', () => {
  it('names the browser and the device', () => {
    expect(describeBrowser('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36')).toBe('Chrome on Windows')
    expect(describeBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1')).toBe('Safari on iPhone')
    expect(describeBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0')).toBe('Edge on Mac')
    expect(describeBrowser('')).toBe('A browser')
  })
})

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

describe('the scripted briefing agent', () => {
  const conversation = () => {
    let brief = emptyBrief({ name: "Lerato's Hair Studio", type: 'Hair and beauty', town: 'Soshanguve' })
    const history: BriefMessage[] = []
    const say = async (text: string) => {
      const message: BriefMessage = { role: 'user', text }
      const turn = await scriptedAgent.turn({ brief, history, message, loadAttachment: async () => Buffer.alloc(0) })
      expect(briefSchema.safeParse(turn.brief).success).toBe(true)
      brief = turn.brief
      history.push(message, turn.reply)
      return turn.reply
    }
    return { say, brief: () => brief }
  }

  it('asks for each missing item in turn until the brief is complete', async () => {
    const { say, brief } = conversation()

    const users = await say('A booking app for my hair salon where clients pay a deposit')
    expect(users).toMatchObject({ asks: 'users', multi: true })
    expect(users.options?.map((o) => o.label)).toEqual(['My customers', 'My staff', 'Just me'])
    expect((await say('My customers, My staff')).asks).toBe('features')
    const payments = await say('Services and prices, Staff calendars, Booking page, Deposits')
    expect(payments.text).toBe('Should people pay inside the app?')
    expect(payments.multi).toBeUndefined()
    expect((await say('PayFast')).asks).toBe('messages')
    const done = await say('SMS, Email')

    expect(done.asks).toBeUndefined()
    expect(missing(brief())).toEqual([])
    expect(brief().users.map((u) => u.role)).toEqual(['Customers', 'Staff', 'Owner'])
    expect(brief().features.map((f) => f.name)).toEqual(['Services and prices', 'Staff calendars', 'Booking page', 'Deposits'])
    expect(brief().services).toEqual({ payments: 'payfast', sms: 'Reminders and updates', email: 'Receipts and confirmations' })
    expect(brief().appName).toBe('Lerato App')
  })

  it('takes any wording for an answer without breaking the brief', async () => {
    const { say, brief } = conversation()
    const long = 'word '.repeat(300)

    await say('Membership and fees for my online business')
    expect((await say('The people who join my online community every month and pay their fees, plus me')).asks).toBe('features')
    expect(brief().users).toEqual([
      { role: 'Users', does: 'The people who join my online community every month and pay their fees, plus me' },
    ])
    await say(`Sign-ups, ${long}, Fees`)
    expect(brief().features.every((f) => f.name.length <= 60 && f.detail.length <= 240)).toBe(true)
    await say(long)
    await say(long)
    expect(missing(brief())).toEqual([])
  })
})
