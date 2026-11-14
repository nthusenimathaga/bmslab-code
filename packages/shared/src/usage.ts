/**
 * Building and messages: the windows each limit counts in, and what message top-ups cost.
 * Nothing here touches Node, so the studio shows the same sums the API checks.
 */

/** South Africa keeps one time all year, two hours ahead of UTC. */
const SAST = 2 * 60 * 60 * 1000
const DAY = 24 * 60 * 60 * 1000

export type Window = { start: Date; end: Date }
export type Windows = { day: Window; week: Window; month: Window }

/** Midnight in South Africa at the start of the day a moment falls in. */
export function startOfDay(now: Date): Date {
  const local = now.getTime() + SAST
  return new Date(local - (local % DAY) - SAST)
}

/** Monday 00:00 in South Africa at the start of the week a moment falls in. */
export function startOfWeek(now: Date): Date {
  const day = startOfDay(now)
  const weekday = new Date(day.getTime() + SAST).getUTCDay()
  return new Date(day.getTime() - ((weekday + 6) % 7) * DAY)
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month + 1, 0)).getUTCDate()

/** Midnight in South Africa on a day of a month, moved back to the month's last day when it is shorter. */
function onDay(year: number, month: number, day: number): Date {
  const y = year + Math.floor(month / 12)
  const m = ((month % 12) + 12) % 12
  return new Date(Date.UTC(y, m, Math.min(day, daysIn(y, m))) - SAST)
}

/**
 * The month a moment falls in, counted from the anchor's day of the month: the day the
 * workspace first paid, or the day it was made while it is still on its trial. A workspace
 * anchored on the 31st renews on the last day of shorter months.
 */
export function monthWindow(now: Date, anchor: Date): Window {
  const day = new Date(anchor.getTime() + SAST).getUTCDate()
  const today = new Date(now.getTime() + SAST)
  const year = today.getUTCFullYear()
  let month = today.getUTCMonth()
  if (onDay(year, month, day) > now) month -= 1
  return { start: onDay(year, month, day), end: onDay(year, month + 1, day) }
}

/** The same day a number of months on, kept on the anchor's day of the month. */
export function addMonths(from: Date, months: number, anchor: Date = from): Date {
  const day = new Date(anchor.getTime() + SAST).getUTCDate()
  const local = new Date(from.getTime() + SAST)
  return onDay(local.getUTCFullYear(), local.getUTCMonth() + months, day)
}

/** Today, this week and this month, for a workspace anchored where it is. */
export function windows(now: Date, anchor: Date): Windows {
  const day = startOfDay(now)
  const week = startOfWeek(now)
  return {
    day: { start: day, end: new Date(day.getTime() + DAY) },
    week: { start: week, end: new Date(week.getTime() + 7 * DAY) },
    month: monthWindow(now, anchor),
  }
}

/** One limit as the studio shows it: how much of it is used, and when it starts again. */
export type Bar = { percent: number; resetsAt: string }
export type BuildUsage = { day: Bar; week: Bar; month: Bar }

/** The share of a limit used, as a whole percent from 0 to 100. It only shows 100 once the limit is used up. */
export const percentOf = (used: number, limit: number) => (limit <= 0 || used >= limit ? 100 : Math.min(99, Math.round((used / limit) * 100)))

/** The limit closest to running out: what the ring in the top bar shows. */
export const fullest = (usage: BuildUsage) => Math.max(usage.day.percent, usage.week.percent, usage.month.percent)

/** At this share of a limit the owner is warned, and the ring turns orange. */
export const WARN_PERCENT = 80

/** A build under way may go this share past a limit to save its work. Then it pauses until the limit resets. */
export const OVER_LIMIT_SHARE = 0.1

// ---------------------------------------------------------------------------------------
// Message top-ups

export const channels = ['sms', 'email'] as const
export type Channel = (typeof channels)[number]

/** Top-ups last this long and are used only once the month's allowance is gone. */
export const TOPUP_MONTHS = 12

/**
 * The sliders on the Billing page. A price is per 1,000 messages, in cents, and falls as
 * more is bought: the first tier whose `from` the amount reaches applies to all of it.
 */
export const topUps: Record<Channel, { min: number; max: number; step: number; tiers: readonly { from: number; per1000: number }[] }> = {
  sms: {
    min: 100,
    max: 5000,
    step: 100,
    tiers: [
      { from: 2000, per1000: 47_000 },
      { from: 500, per1000: 52_000 },
      { from: 0, per1000: 59_000 },
    ],
  },
  email: {
    min: 5000,
    max: 100_000,
    step: 5000,
    tiers: [
      { from: 50_000, per1000: 2_000 },
      { from: 20_000, per1000: 2_200 },
      { from: 0, per1000: 2_500 },
    ],
  },
}

/** Whether an amount is one the slider can land on. */
export const validTopUp = (channel: Channel, amount: number) => {
  const range = topUps[channel]
  return Number.isInteger(amount) && amount >= range.min && amount <= range.max && (amount - range.min) % range.step === 0
}

/** What a top-up costs, in cents. */
export function topUpPrice(channel: Channel, amount: number): number {
  const tier = topUps[channel].tiers.find((t) => amount >= t.from)!
  return Math.round((amount * tier.per1000) / 1000)
}

/** What the same amount would cost at the first tier's price, in cents, to show the saving. */
export const listPrice = (channel: Channel, amount: number) => Math.round((amount * topUps[channel].tiers.at(-1)!.per1000) / 1000)
