import { OVER_LIMIT_SHARE, windows } from '@bms/shared/usage'
import { describe, expect, it } from 'vitest'
import { planPrice, proratedExtra } from '../billing/service'
import { budgetLeftCents, buildBars, creditsFor, creditsShare, outOfRoom, planState, roomCents, wontFit, zarCents, type Building } from './service'

const now = new Date('2026-11-13T10:00:00Z')
const anchor = new Date('2026-10-20T08:00:00Z')
const limits = { day: 4_500, week: 8_000, month: 12_000 }
const building = (used: Building['used']): Building => ({ windows: windows(now, anchor), used, limits })

describe('building limits', () => {
  it('lets building start while every limit has room', () => {
    expect(outOfRoom(building({ day: 4_499, week: 7_000, month: 11_000 }))).toBeNull()
  })

  it('names the longest wait first', () => {
    expect(outOfRoom(building({ day: 4_500, week: 8_000, month: 12_000 }))).toBe('You’ve used this month’s build usage. It’s back on 20 November.')
    expect(outOfRoom(building({ day: 4_500, week: 8_000, month: 9_000 }))).toBe('You’ve used this week’s build usage. It’s back on Monday.')
    expect(outOfRoom(building({ day: 4_600, week: 5_000, month: 9_000 }))).toBe('You’ve used today’s build usage. It’s back at midnight.')
  })

  it('shows each window as a percent with when it resets', () => {
    const bars = buildBars(building({ day: 2_250, week: 8_800, month: 3_000 }))
    expect(bars.day).toEqual({ percent: 50, resetsAt: '2026-11-13T22:00:00.000Z' })
    expect(bars.week).toEqual({ percent: 100, resetsAt: '2026-11-15T22:00:00.000Z' })
    expect(bars.month).toEqual({ percent: 25, resetsAt: '2026-11-19T22:00:00.000Z' })
  })

  it('turns rand of AI cost into cents and builder credits, and credits into a share of the month', () => {
    const credit = { CREDIT_RAND: 0.25 }
    expect(zarCents(16_800_000)).toBe(1_680)
    // Any use at all is a credit; R0.25 exactly is one, a cent over is two.
    expect(creditsFor(0, credit)).toBe(0)
    expect(creditsFor(1, credit)).toBe(1)
    expect(creditsFor(250_000, credit)).toBe(1)
    expect(creditsFor(260_000, credit)).toBe(2)
    expect(creditsShare(48, credit, 12_000)).toBe(10)
  })
})

describe('room for a build', () => {
  const credit = { CREDIT_RAND: 0.25 }

  it('is what is left before the tightest limit, and a tenth of that limit past it', () => {
    expect(OVER_LIMIT_SHARE).toBe(0.1)
    expect(roomCents(building({ day: 4_000, week: 5_000, month: 6_000 }))).toBe(500)
    expect(roomCents(building({ day: 4_000, week: 5_000, month: 6_000 }), OVER_LIMIT_SHARE)).toBeCloseTo(950)
    expect(roomCents(building({ day: 1_000, week: 7_900, month: 6_000 }), OVER_LIMIT_SHARE)).toBeCloseTo(900)
    expect(roomCents(building({ day: 4_700, week: 5_000, month: 6_000 }))).toBe(-200)
  })

  it('is what a run may still spend on its budget, never below nothing', () => {
    // 60 credits of R0.25 is R15, and R8.40 is already spent.
    expect(budgetLeftCents({ budget: 60, costMicroZar: 8_400_000 }, credit)).toBeCloseTo(660)
    expect(budgetLeftCents({ budget: 10, costMicroZar: 8_400_000 }, credit)).toBe(0)
  })

  it('warns when the work may pass a limit by more than the margin, naming the tightest one', () => {
    expect(wontFit(building({ day: 1_000, week: 2_000, month: 3_000 }), 1_500)).toBeNull()
    // R0.10 left today, but a R2.50 question still ends inside the R4.50 margin.
    expect(wontFit(building({ day: 4_490, week: 5_000, month: 6_000 }), 250)).toBeNull()
    expect(wontFit(building({ day: 4_000, week: 5_000, month: 6_000 }), 1_500)).toBe(
      'This may not finish with the build usage you have left today. It will start, and if it reaches the limit it saves its work and pauses until midnight.',
    )
    expect(wontFit(building({ day: 0, week: 7_000, month: 11_800 }), 1_500)).toBe(
      'This may not finish with the build usage you have left this month. It will start, and if it reaches the limit it saves its work and pauses until 20 November.',
    )
  })
})

describe('the plan', () => {
  it('is on its trial until paid, then paid unless a renewal failed', () => {
    expect(planState({ paidUntil: null, trialEndsAt: new Date('2026-11-20T00:00:00Z') }, null, now)).toBe('trial')
    expect(planState({ paidUntil: null, trialEndsAt: new Date('2026-11-13T09:00:00Z') }, null, now)).toBe('ended')
    expect(planState({ paidUntil: new Date('2026-12-01T00:00:00Z'), trialEndsAt: null }, null, now)).toBe('paid')
    expect(planState({ paidUntil: new Date('2026-12-01T00:00:00Z'), trialEndsAt: null }, now, now)).toBe('unpaid')
  })

  it('charges a year at a time on yearly, and extra apps on top of monthly', () => {
    const plan = { priceCents: 39_900, yearlyPriceCents: 29_900, extraAppCents: 19_900 }
    expect(planPrice(plan, 'monthly', 0)).toBe(39_900)
    expect(planPrice(plan, 'monthly', 2)).toBe(79_700)
    expect(planPrice(plan, 'yearly', 2)).toBe(358_800)
  })

  it('charges an extra Online app for the days left in the month', () => {
    // The month runs 20 October to 20 November: 31 days, 7 of them left.
    const { cents, until } = proratedExtra(19_900, anchor, now)
    expect(until).toEqual(new Date('2026-11-19T22:00:00Z'))
    expect(cents).toBe(Math.round((19_900 * 7) / 31))
  })
})
