/**
 * What the admin console's pages and the API say to each other.
 * Nothing here touches Node, so the studio's pages use the same types as the API.
 */

import type { HelpRequest } from './account'

/** How long a browser may use the admin console after its second factor was given, in hours. */
export const ADMIN_HOURS = 12

/**
 * Where one of the team stands with their second factor. setup: their authenticator app has
 * not been given the secret yet. code: it has, and this browser owes a code. ok: the console is open.
 */
export type AdminAccess = { state: 'setup'; secret: string; uri: string } | { state: 'code' } | { state: 'ok' }

/** The numbers beside the console's menu. */
export type AdminCounts = { reviews: number; flags: number; help: number }

export type RunState = 'queued' | 'running' | 'waiting' | 'paused' | 'done' | 'failed'

export type BuildRow = {
  id: string
  appId: string
  app: string
  workspace: string
  workspaceId: string | null
  /** The step being built, or the start of what the owner asked for. */
  title: string
  status: RunState
  /** Credits used so far against what was planned. */
  used: number
  budget: number
  at: string
}

export type BuildDetail = BuildRow & {
  startedAt: string | null
  launches: number
  /** The builder's own words about how it ended. */
  summary: string | null
  steps: { title: string; credits: number | null; status: 'pending' | 'building' | 'done' | 'failed' }[]
  log: { at: string; text: string; tone: 'plain' | 'good' | 'bad' }[]
  canCancel: boolean
  canRetry: boolean
  /** The team may open the app in Test: the build failed, or the owner's permission on a help request still runs. */
  canOpenTest: boolean
}

export type NodeState = {
  name: string
  /** What the node is for: "Studio, API", "Client apps". */
  roles: string
  /** Shares in use, 0 to 1. Null when not known. */
  cpu: number | null
  memory: number | null
  ready: boolean
}

export type Overview = {
  liveApps: number
  liveThisWeek: number
  buildsRunning: number
  buildsQueued: number
  reviewsWaiting: number
  oldestReview: string | null
  /** What building cost BMS today across every workspace, in rand cents, and how many workspaces built. */
  buildingTodayCents: number
  workspacesToday: number
  /**
   * Rand to the dollar that AI costs count at now: the market rate with a buffer, or the floor.
   * `source` is feed, operator or floor; `checkedAt` is when the daily feed was last read.
   */
  usdZar: { rate: number; market: number | null; day: string | null; source: string; checkedAt: string | null }
  /** Null when the metrics could not be read. */
  nodes: NodeState[] | null
  emailThisHour: number
  emailCap: number
  /** Over the last week of Live email, 0 to 1. Null when none was sent. */
  bounceRate: number | null
  complaintRate: number | null
  /** The last day the audit log was exported for, as YYYY-MM-DD. */
  auditExported: string | null
  /** When the database and the stored files were both last copied off-site. Null before the first of each. */
  lastBackup: string | null
  builds: BuildRow[]
}

export type WorkspaceRow = {
  id: string
  name: string
  owner: string
  ownerEmail: string
  apps: { id: string; name: string; live: boolean; offline: boolean }[]
  /** This month's building, as a percent of the month's limit. */
  building: number
  plan: 'trial' | 'paid' | 'ended' | 'unpaid'
  trialEndsAt: string | null
  status: 'active' | 'low' | 'suspended'
  /** Why it is suspended, and whether an open Safety flag did it, in which case dismissing the flag lifts it. */
  suspended: { reason: string; byFlag: boolean } | null
  joined: string
  team: number
  invitedBy: string
}

export type InviteRow = {
  code: string
  business: string | null
  email: string | null
  status: 'used' | 'waiting' | 'expired' | 'revoked'
  createdAt: string
}

export type Invites = { invites: InviteRow[]; waitlist: { email: string; prompt: string | null; at: string }[] }

export type Flag = {
  id: string
  appId: string | null
  app: string
  workspace: string
  source: 'brief' | 'publish' | 'sending' | 'report'
  severity: 'high' | 'medium' | 'low'
  reason: string
  evidence: string[]
  /** What the system already did. */
  done: string
  status: 'open' | 'dismissed' | 'upheld'
  askedAt: string | null
  at: string
  /** The app is offline now. */
  offline: boolean
}

export const flagSources: Record<Flag['source'], string> = {
  brief: 'Summary',
  publish: 'Publishing',
  sending: 'Sending message',
  report: 'User report',
}

export type AuditRow = {
  id: number
  at: string
  actor: 'team' | 'client' | 'system'
  who: string
  role: string
  action: string
  /** The address it came from, cut to its network, or the service that did it. */
  origin: string
}

export type AdminHelpRequest = HelpRequest & {
  workspace: string
  /** The owner let the team open the app in Test, and that permission still runs. */
  canOpenTest: boolean
}

/** What "Report a problem" sends. */
export const REPORT_MAX = 2000
