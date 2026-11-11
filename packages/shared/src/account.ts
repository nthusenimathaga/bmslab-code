/**
 * What the studio's Billing and Help pages and the API say to each other.
 * Nothing here touches Node.
 */

export type Invoice = {
  id: string
  number: number
  at: string
  description: string
  amountCents: number
  status: 'pending' | 'paid' | 'failed'
}

export type Billing = {
  workspace: string
  balance: number
  /** Credits used this month, across every app. */
  used: number
  allowance: number
  /** The date the next allowance arrives, as YYYY-MM-DD. */
  resetsOn: string
  plan: { name: string; priceCents: number }
  packs: { credits: number; priceCents: number }[]
  card: {
    saved: boolean
    /** PayFast's page for changing the saved card, where it has one. */
    changeUrl: string | null
  }
  /** This month's plan, when it is not paid yet: what is owed, and when building pauses. */
  due: { invoiceId: string; amountCents: number; pausesOn: string; paused: boolean } | null
  usage: { app: string; credits: number }[]
  invoices: Invoice[]
  /** Only an owner pays. */
  canManage: boolean
}

/** What paying for something answers: it is paid, or the owner goes to PayFast's page to pay it. */
export type Paid = { paid: true } | { paid: false; redirect: string }

export const helpTopics = [
  { id: 'build', label: 'A build is stuck' },
  { id: 'payments', label: 'Payments' },
  { id: 'domain', label: 'My domain' },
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
