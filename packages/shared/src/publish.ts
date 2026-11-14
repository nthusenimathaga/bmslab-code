/**
 * What the studio and the API say to each other about publishing: the checklist before a
 * publish, a release and its review, and an app's domains.
 * Nothing here touches Node, so the studio's pages use the same types as the API.
 */

import type { Section } from './dashboard'

/** One line of Publish's checklist. A check that blocks stops the publish; a warning only informs. */
export type Check = {
  id: string
  text: string
  state: 'pass' | 'warn' | 'block'
  /** Where the owner puts it right: a dashboard section, the builder, or the Billing page. */
  fix?: Section | 'builder' | 'billing'
}

export type Preflight = {
  /** The Test version a publish would put in Live. Null while nothing is built. */
  version: number | null
  /** The address customers will use. */
  address: string
  /** True when nothing has been published before: Live data starts empty, and the owner says they know. */
  first: boolean
  /** True when someone at BMS looks before it goes live. */
  review: boolean
  checks: Check[]
  canPublish: boolean
  /**
   * When this app would be one more Online app than the plan includes: what it costs a month,
   * and for the rest of this month. Charged when it goes online; the owner agrees first.
   */
  extra: { monthlyCents: number; todayCents: number; included: number } | null
}

export type ReleaseState = 'review' | 'changes' | 'rejected' | 'cancelled' | 'rolling' | 'live' | 'failed'

export type ReviewMessage = { from: 'owner' | 'reviewer'; name: string; text: string; at: string }

/** A release as its owner sees it. */
export type Release = {
  id: string
  version: number
  status: ReleaseState
  rollback: boolean
  /** Whether a person looked, or will. */
  reviewed: boolean
  address: string
  url: string
  checks: Check[]
  submittedAt: string
  decidedAt: string | null
  liveAt: string | null
  reviewer: string | null
  note: string | null
  items: string[]
  thread: ReviewMessage[]
  /** Why the rollout stopped. Live was left as it was. */
  error: string | null
  canEdit: boolean
}

/** A release as the reviewer sees it. */
export type Review = {
  id: string
  status: 'review' | 'changes'
  app: string
  workspace: string
  address: string
  version: number
  /** Why a person is looking: "First publish", "Adds file uploads". */
  reasons: string[]
  submittedAt: string
  summary: string
  uses: string[]
  checks: Check[]
  note: string | null
  items: string[]
  thread: ReviewMessage[]
}

export const reviewChecklist = ['Legal in SA', 'Messaging has consent', 'Business details shown', 'Matches approved build steps'] as const

export type DnsRecord = { type: 'CNAME' | 'A'; name: string; value: string }

export type Address = {
  host: string
  url: string
  /** own: the app's bmslab address. domain: one the owner connected or bought. test: the private Test version. */
  kind: 'own' | 'domain' | 'test'
  primary: boolean
  status: string
  tone: 'green' | 'orange' | 'grey'
  /** Verified, so it can be made the primary address. */
  verified: boolean
}

export type PendingDomain = { host: string; registrable: string; record: DnsRecord; lastCheckedAt: string | null }

export type Domains = {
  addresses: Address[]
  /** Domains still waiting for their DNS record. */
  pending: PendingDomain[]
  canEdit: boolean
  canBuy: boolean
}

export type DomainOffer = { domain: string; available: boolean; priceCents: number }

/** What a year of each ending costs, in cents. */
export const domainPrices: Record<string, number> = { 'co.za': 9900, com: 34900, africa: 29900 }
