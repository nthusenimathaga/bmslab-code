import type { PlanState } from '@bms/shared/account'
import type { Brief, BriefMessage } from '@bms/shared/brief'
import type { BuildUsage } from '@bms/shared/usage'
import type { AppStatus } from '@bms/shared/workspace'

/** Talks to the platform API, which is served under /api on the studio's own address. */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

type Options = { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown; file?: File }

export async function api<T>(path: string, { method, body, file }: Options = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: method ?? (body !== undefined || file ? 'POST' : 'GET'),
    headers: file ? { 'content-type': file.type } : body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: file ?? (body !== undefined ? JSON.stringify(body) : undefined),
  }).catch(() => {
    throw new ApiError(0, 'offline', 'Cannot reach BMS. Check your internet connection.')
  })
  const data = (await res.json().catch(() => null)) as { code?: string; message?: string } | null
  if (!res.ok) throw new ApiError(res.status, data?.code ?? 'error', data?.message ?? 'Something went wrong. Please try again.')
  return data as T
}

export type Role = 'owner' | 'editor' | 'viewer'

export type Me = {
  user: { id: string; email: string; name: string | null; phone: string | null }
  /** One of the BMS team, who review what owners publish. */
  operator: boolean
  workspace: { id: string; name: string; businessType: string | null; town: string | null; phone: string | null } | null
  role: Role | null
  workspaces: { id: string; name: string; role: Role }[]
  /** How much of today's, this week's and this month's building is used. Null outside a workspace. */
  usage: BuildUsage | null
  /** Where the plan stands, for the trial banner and the pay screen. */
  plan: { state: PlanState['state']; trialEndsAt: string | null } | null
  /** Why BMS has building and publishing on hold for this workspace, or null. */
  suspended: string | null
  needs: { business: boolean; terms: boolean }
  /** The app they described on the website, until their first app exists. */
  idea: string | null
}

/** The signed-in person, or null when nobody is signed in. */
export const loadMe = () =>
  api<Me>('/me').catch((err) => {
    if (err instanceof ApiError && err.status === 401) return null
    throw err
  })

export type Stage = 'brief' | 'plan' | 'approved'
export type AppSummary = { id: string; name: string; slug: string | null; stage: Stage; status: AppStatus; updatedAt: string }
export type AppDetail = {
  id: string
  name: string
  stage: Stage
  canEdit: boolean
  brief: { data: Brief; messages: BriefMessage[]; locked: boolean }
  /** The look chosen on the Design screen, as manifest.json's theme. Null until the owner chooses. */
  theme: Record<string, unknown> | null
  /** Whether the app has been built, so a new look becomes a new version. */
  built: boolean
}

export type PlanStep = {
  key: string
  title: string
  detail: string
  fixed: boolean
  removed: boolean
  estimate: number
  budget: number | null
}
export type Plan = {
  id: string
  status: 'draft' | 'approved'
  approvedAt: string | null
  steps: PlanStep[]
  /** Builder credits the steps are estimated at, and that as a share of a month's building. */
  total: number
  share: number
  /** Why the build cannot start now, when a building limit is used up. */
  blocked: string | null
  /** When the steps look bigger than the building left: they start, and may pause part way. */
  tight: string | null
}

export type Team = {
  canManage: boolean
  members: { userId: string; name: string | null; email: string; role: Role; lastActive: string | null; you: boolean }[]
  invites: { code: string | null; email: string; role: Role }[]
}

export type Notification = { event: string; label: string; email: boolean; sms: boolean }
export type Device = { browser: string; current: boolean; lastSeenAt: string }
