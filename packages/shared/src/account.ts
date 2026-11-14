/**
 * What the studio's Billing and Help pages and the API say to each other.
 * Nothing here touches Node.
 */

import type { BuildUsage, Channel } from './usage'

export type Invoice = {
  id: string
  number: number
  at: string
  description: string
  amountCents: number
  status: 'pending' | 'paid' | 'failed'
}

export const cycles = ['monthly', 'yearly'] as const
export type Cycle = (typeof cycles)[number]

/** Where the workspace's plan stands: on its free trial, paid up, or held until it is paid. */
export type PlanState = {
  name: string
  /** A month's price on each cycle, in cents. The yearly one is charged twelve months at a time. */
  monthlyCents: number
  yearlyCents: number
  cycle: Cycle
  /** The cycle chosen for the next renewal, when it differs. */
  nextCycle: Cycle | null
  /** While on the trial: when it ends. */
  trialEndsAt: string | null
  /** Once paid: when the plan renews. */
  renewsAt: string | null
  /**
   * trial: free for now. paid: all well. ended: the trial is over and nothing is paid, so
   * building is paused and Online apps are on a break. unpaid: a renewal failed.
   */
  state: 'trial' | 'paid' | 'ended' | 'unpaid'
}

/** One kind of message: this month's allowance, what is used of it, and the top-ups left after it. */
export type MessageUsage = { used: number; allowance: number; topUps: number; resetsAt: string }

/** One app on the Usage tab. */
export type AppUsage = {
  id: string
  name: string
  online: boolean
  /** Its share of this month's building, as a percent of the month's limit. */
  building: number
  /** Bytes used and allowed, in Test and, once it is online, Online. Null when not measured yet. */
  test: { files: number; database: number } | null
  live: { files: number; database: number } | null
}

export type Billing = {
  workspace: string
  plan: PlanState
  building: BuildUsage
  messages: Record<Channel, MessageUsage>
  apps: {
    online: number
    /** Online apps the plan includes, and what each one more costs a month, in cents. */
    included: number
    extraCents: number
    test: number
    testLimit: number
  }
  usage: AppUsage[]
  card: {
    saved: boolean
    /** PayFast's page for changing the saved card, where it has one. */
    changeUrl: string | null
  }
  /** A renewal that is not paid yet: what is owed, and when building pauses. */
  due: { invoiceId: string; amountCents: number; pausesOn: string; paused: boolean } | null
  invoices: Invoice[]
  /** Only an owner pays. */
  canManage: boolean
}

/** What paying for something answers: it is paid, or the owner goes to PayFast's page to pay it. */
export type Paid = { paid: true } | { paid: false; redirect: string }

export const helpTopics = [
  { id: 'build', label: 'Build is stuck' },
  { id: 'payments', label: 'Payments' },
  { id: 'domain', label: 'Web address' },
  { id: 'billing', label: 'Billing' },
  { id: 'other', label: 'Something else' },
] as const
export type HelpTopic = (typeof helpTopics)[number]['id']

export type HelpMessage = { from: 'owner' | 'team'; name: string; text: string; at: string }

export type HelpRequest = {
  id: string
  topic: HelpTopic
  app: string | null
  status: 'open' | 'answered' | 'closed'
  at: string
  messages: HelpMessage[]
}

export type Help = { apps: { id: string; name: string }[]; requests: HelpRequest[] }

/** How many days the team may open an app in Test when the owner ticks the box. */
export const HELP_ACCESS_DAYS = 7
