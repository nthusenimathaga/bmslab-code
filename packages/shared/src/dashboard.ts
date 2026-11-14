/**
 * What the studio's dashboard and the API say to each other about an app's own data: its
 * tables, users, files, messages and logs, in Test or in Live.
 * Nothing here touches Node, so the studio's pages use the same types as the API.
 */

import type { MessageUsage } from './account'
import type { Channel } from './usage'

export type Env = 'test' | 'live'

export const sections = ['overview', 'data', 'users', 'files', 'payments', 'messages', 'domain', 'connections', 'logs', 'settings'] as const
export type Section = (typeof sections)[number]

/** One line of an app's log: when, what kind of thing happened, and what, in plain words. */
export type LogEntry = { at: string; type: string; text: string }

export type Figure = { label: string; value: number | null; format: 'number' | 'rand' }

/** One line of the Health card. ok is null when there is nothing to judge yet; at, when it last happened. */
export type HealthLine = { name: string; text: string; ok: boolean | null; at?: string }

/** The dashboard's front page, in words a business owner reads at a glance. */
export type Overview = {
  /** Pages people opened in the last 7 days. Null while the logs cannot be read. */
  visits: number | null
  /** Different people (by connection) who opened a page in the last 7 days. */
  visitors: number | null
  /** People with an account in the app. Null when the app has no sign-in. */
  users: number | null
  /** What the app's records and files take up, in bytes. */
  spaceBytes: number
  /** Whether people can open the app right now, in plain words. */
  status: { text: string; ok: boolean }
  /** When what is running was last changed. */
  changedAt: string | null
  /** The figures the app declares in its manifest. */
  figures: Figure[]
  /** The app's one daily series, over the last 14 days. */
  series: { label: string; points: { day: string; value: number }[] } | null
  activity: LogEntry[]
  /** The checks it passed, its certificate, its last backup and, once Online, its uptime. */
  health: HealthLine[]
}

export type DataTables = { tables: { name: string; rows: number }[] }

export type DataColumn = {
  name: string
  /** The column's type as Postgres writes it, such as text, integer or timestamp with time zone. */
  type: string
  /** True when a new row cannot leave it out. */
  required: boolean
}

export type DataRows = {
  columns: DataColumn[]
  /** The column that tells rows apart. Rows of a table without one cannot be edited. */
  key: string | null
  rows: Record<string, string | number | boolean | null>[]
  total: number
}

/** What the owner typed for each column. An empty box is left to the database's default, or cleared. */
export type RowValues = Record<string, string>

export type AppUser = {
  id: string
  name: string
  /** The email address or phone number they sign in with. */
  contact: string
  role: string
  lastSeen: string | null
  blocked: boolean
}

export type AppUsers = { roles: { role: string; count: number }[]; users: AppUser[]; total: number }

export type FileEntry = { key: string; size: number; at: string }
export type Files = { files: FileEntry[]; usedBytes: number; quotaBytes: number }

export type MessageEntry = {
  id: string
  channel: 'email' | 'sms'
  to: string
  text: string
  /**
   * sent: handed to the network. delivered, bounced, complained: what it reported afterwards.
   * queued: waiting its turn. dropped: a Test message to someone who is not a tester.
   * refused: a limit stopped it, and detail says which.
   */
  status: 'sent' | 'delivered' | 'bounced' | 'complained' | 'queued' | 'failed' | 'dropped' | 'refused'
  /** Why it was refused or failed, in plain words. */
  detail: string | null
  at: string
}

export type Messages = {
  /** What every text starts with. South African networks carry no sender names. */
  smsPrefix: string
  emailFrom: string
  /** The whole workspace's texts and emails this month, all apps together, against the plan's allowance and top-ups. */
  month: Record<Channel, MessageUsage>
  /** Why the app may send nothing, when BMS has stopped it. */
  stopped: string | null
  log: MessageEntry[]
  /** Who may receive Test messages, beside the team. */
  testers: string[]
}

/** One environment's PayFast keys, as the page may show them: never the key or the passphrase themselves. */
export type PaymentKeys = { merchantId: string; verifiedAt: string } | null

export type PaymentEntry = {
  id: string
  /** What was paid for, in the app's words. */
  description: string
  payer: string | null
  amountCents: number
  status: 'waiting' | 'paid' | 'cancelled' | 'failed'
  at: string
}

export type Payments = {
  /** Whether the app has been built yet. */
  built: boolean
  /** Whether the app takes payments at all. */
  used: boolean
  providers: { name: string; connected: boolean; available: boolean }[]
  /** The business's own PayFast keys. Test keys are PayFast sandbox keys; Live keys take real money. */
  keys: { test: PaymentKeys; live: PaymentKeys }
  /** The newest payments in the environment being looked at. */
  recent: PaymentEntry[]
  canManage: boolean
}

export type KeySlot = {
  name: string
  kind: 'server' | 'browser'
  usedFor: string
  /** The end of the stored value, such as •••• 4f2a. Null while the owner has not supplied it. */
  value: string | null
  addedAt: string | null
}

export type Connections = {
  /** Whether the app has been built yet. */
  built: boolean
  builtIn: { name: string; status: string; ok: boolean; section: Section | null }[]
  keys: KeySlot[]
}

export type ExportState = {
  id: string
  env: Env
  status: 'running' | 'done' | 'failed'
  at: string
  /** When the download stops working. */
  expiresAt: string | null
}

/** A request from one of the app's own users for a copy of their data, or its deletion. */
export type DataRequest = {
  id: string
  env: Env
  kind: 'copy' | 'delete'
  name: string | null
  contact: string
  status: 'open' | 'done' | 'declined' | 'failed'
  /** Why it could not be carried out. */
  detail: string | null
  at: string
  decidedAt: string | null
}

export type Settings = {
  name: string
  businessName: string
  paused: boolean
  published: boolean
  canManage: boolean
  export: ExportState | null
  /** How long a deleted app's data is kept, in days. */
  purgeDays: number
  /** The privacy notice the app shows its users: a draft until the owner has saved it. */
  privacy: { notice: string; saved: boolean }
  /** Requests under POPIA, newest first. Only an owner decides them. */
  requests: DataRequest[]
  /** BMS has taken the app offline, and why. */
  offline: string | null
}

export type Share = {
  /** The test link, or null while it is off. */
  testLink: string | null
  canManage: boolean
  people: { name: string | null; email: string; role: 'owner' | 'editor' | 'viewer'; you: boolean }[]
}

/** "082 *** 4567": a phone number with its middle hidden, as the dashboard shows it. */
export function maskPhone(phone: string): string {
  const local = phone.startsWith('+27') ? `0${phone.slice(3)}` : phone
  return local.length < 8 ? local : `${local.slice(0, 3)} *** ${local.slice(-4)}`
}
