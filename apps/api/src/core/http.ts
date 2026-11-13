import { schema, type Db } from '@bms/db'
import { hashToken } from '@bms/shared'
import { and, eq, isNull } from 'drizzle-orm'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import type { ServerConfig } from './config'
import type { Mailer } from './mail'

/** What every route module is given. */
export type Context = { db: Db; config: ServerConfig; mail: Mailer }

/** A refusal the person can act on: a status, a short code for the page, and a plain sentence. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export const refuse = (status: number, code: string, message: string) => new Refusal(status, code, message)

export function handleErrors(app: FastifyInstance) {
  app.setErrorHandler((err, req, reply) => {
    if (err instanceof Refusal) return reply.code(err.status).send({ code: err.code, message: err.message })
    if (err instanceof z.ZodError) {
      const issue = err.issues[0]
      const field = issue?.path.join('.')
      return reply.code(400).send({ code: 'invalid', message: `${field ? `${field}: ` : ''}${issue?.message ?? 'Not valid'}` })
    }
    const status = (err as { statusCode?: number }).statusCode
    if (status && status < 500) return reply.code(status).send({ code: 'bad_request', message: (err as Error).message })
    req.log.error(err)
    return reply.code(500).send({ code: 'error', message: 'Something went wrong. Please try again.' })
  })
}

// ---------------------------------------------------------------------------------------
// Sessions

// The __Host- prefix makes the browser refuse the cookie unless it is Secure, has no Domain
// and has Path=/, so no other site under the same parent domain can set or read it.
const COOKIE = '__Host-bms_session'
const SESSION_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

export function sessionCookie(token: string | null): string {
  const base = `${COOKIE}=${token ?? ''}; Path=/; HttpOnly; Secure; SameSite=Lax`
  return token ? `${base}; Max-Age=${SESSION_DAYS * 24 * 60 * 60}` : `${base}; Max-Age=0`
}

function readCookie(req: FastifyRequest): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=')
    if (name === COOKIE) return value.join('=') || null
  }
  return null
}

const rank = { viewer: 1, editor: 2, owner: 3 } as const

export type Viewer = {
  sessionId: string
  /** Until when this browser may use the admin console. Null until its second factor was given. */
  adminUntil: Date | null
  user: typeof schema.users.$inferSelect
  /** The workspace this browser is looking at, and what the person may do in it. */
  workspace: typeof schema.workspaces.$inferSelect | null
  role: schema.Role | null
}

declare module 'fastify' {
  interface FastifyRequest {
    viewer: Viewer | null
  }
}

async function loadViewer(db: Db, req: FastifyRequest): Promise<Viewer | null> {
  const token = readCookie(req)
  if (!token) return null
  const [row] = await db
    .select({ session: schema.sessions, user: schema.users })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .where(and(eq(schema.sessions.id, hashToken(token)), isNull(schema.sessions.revokedAt)))
    .limit(1)
  if (!row) return null
  const { session, user } = row
  const idleMs = Date.now() - session.lastSeenAt.getTime()
  if (idleMs > SESSION_DAYS * DAY_MS) return null
  if (idleMs > 5 * 60 * 1000) {
    await db.update(schema.sessions).set({ lastSeenAt: new Date() }).where(eq(schema.sessions.id, session.id))
  }

  const memberships = await db
    .select({ workspace: schema.workspaces, role: schema.memberships.role })
    .from(schema.memberships)
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.memberships.workspaceId))
    .where(eq(schema.memberships.userId, user.id))
    .orderBy(schema.memberships.createdAt)
  const current = memberships.find((m) => m.workspace.id === session.workspaceId) ?? memberships[0]
  return { sessionId: session.id, adminUntil: session.adminUntil, user, workspace: current?.workspace ?? null, role: current?.role ?? null }
}

/** What the website may ask for: leave an email address, and voice typing in its prompt box. */
const siteRoutes = new Set(['/api/auth/waitlist', '/api/voice/site-token'])

/**
 * Before every request: work out who is asking, and refuse a change that did not come from
 * the studio's own pages. Together with SameSite=Lax this stops another site acting as the person.
 */
export function guardRequests(app: FastifyInstance, { db, config }: Context) {
  app.decorateRequest('viewer', null)
  app.addHook('onRequest', async (req) => {
    // The edge's own questions carry requests from the public, of any kind, and no session.
    // Neither does a payment provider's notification, which is checked by its signature instead.
    if (!req.url.startsWith('/api/') || req.url.startsWith('/api/health') || req.url.startsWith('/api/edge/') || req.url.startsWith('/api/hooks/')) return
    const fromSite = siteRoutes.has(req.url) && config.SITE_URL !== undefined && req.headers.origin === config.SITE_URL
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers.origin !== config.STUDIO_URL && !fromSite) {
      throw refuse(403, 'bad_origin', 'This request did not come from the studio.')
    }
    req.viewer = await loadViewer(db, req)
  })
}

/** The signed-in person, or a 401 that sends the page to sign-in. */
export function signedIn(req: FastifyRequest): Viewer {
  if (!req.viewer) throw refuse(401, 'signed_out', 'Sign in to continue.')
  return req.viewer
}

export type Member = Viewer & { workspace: NonNullable<Viewer['workspace']>; role: schema.Role }

/** The signed-in person as a member of their current workspace, with at least this role. */
export function member(req: FastifyRequest, atLeast: schema.Role = 'viewer'): Member {
  const viewer = signedIn(req)
  if (!viewer.workspace || !viewer.role) throw refuse(403, 'no_workspace', 'You aren’t in a workspace yet.')
  if (rank[viewer.role] < rank[atLeast]) {
    const needs = atLeast === 'owner' ? 'Only an owner' : 'Only an owner or editor'
    throw refuse(403, 'not_allowed', `${needs} can do that.`)
  }
  return viewer as Member
}

/** The signed-in person as one of the BMS Lab team. To anyone else the admin routes do not exist. */
export function teamMember(req: FastifyRequest): Viewer {
  const viewer = signedIn(req)
  if (!viewer.user.operator) throw refuse(404, 'not_found', 'There is nothing here.')
  return viewer
}

/** One of the team whose browser has also given its second factor. Everything in the admin console needs this. */
export function operator(req: FastifyRequest): Viewer {
  const viewer = teamMember(req)
  if (!viewer.adminUntil || viewer.adminUntil < new Date()) {
    throw refuse(403, 'second_factor', 'Enter the code from your authenticator app to open the admin console.')
  }
  return viewer
}

export const clientIp = (req: FastifyRequest) => req.ip

export const setSession = (reply: FastifyReply, token: string | null) => reply.header('set-cookie', sessionCookie(token))
