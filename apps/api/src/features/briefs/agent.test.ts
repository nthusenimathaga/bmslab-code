import { briefSchema, emptyBrief, missing, type BriefMessage } from '@bms/shared/brief'
import { describe, expect, it } from 'vitest'
import { scriptedAgent } from './agent'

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
