import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { and, desc, eq, gt, sql } from 'drizzle-orm'
import type { NodePgDatabase } from 'drizzle-orm/node-postgres'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { z } from 'zod'
import { email } from './email'
import { HttpError } from './errors'
import { authCodes, authSessions, authUsers } from './schema'
import { appSettings } from './settings'
import { sms } from './sms'

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>

// __Host- ties the cookie to this exact host over HTTPS, so no other app on the shared
// domain can read or overwrite it.
const COOKIE = '__Host-session'
const SESSION_DAYS = 30
const CODE_MINUTES = 10
const MAX_ATTEMPTS = 5
const MAX_CODES_PER_HOUR = 5

export type AuthUser = {
  id: string
  phone: string | null
  email: string | null
  name: string | null
  role: string
}

export type AuthOptions<TSchema extends Record<string, unknown>> = {
  db: NodePgDatabase<TSchema>
  /**
   * Phone numbers (E.164) and email addresses that sign in with the owner role.
   * Defaults to the owners the platform knows for this app. Everyone else starts as a customer.
   */
  owners?: string[]
}

export type Auth = {
  /** Register with Fastify to add the sign-in routes under /api/auth. */
  routes: (app: FastifyInstance) => Promise<void>
  /** The signed-in person, or null. */
  getUser: (req: FastifyRequest) => Promise<AuthUser | null>
  /** The signed-in person. Answers 401 when nobody is signed in. */
  requireUser: (req: FastifyRequest) => Promise<AuthUser>
  /** The signed-in person, who must hold one of these roles. Answers 403 otherwise. */
  requireRole: (req: FastifyRequest, ...roles: string[]) => Promise<AuthUser>
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')
const codeHash = (destination: string, code: string) => sha256(`${destination}:${code}`)
const sixDigits = () => String(randomInt(1_000_000)).padStart(6, '0')

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scryptAsync(password, salt, 64)
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt' || !salt || !hash) return false
  const expected = Buffer.from(hash, 'base64url')
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64url'), expected.length)
  return timingSafeEqual(actual, expected)
}

function readCookie(req: FastifyRequest): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, ...rest] = part.trim().split('=')
    if (name === COOKIE) return rest.join('=')
  }
  return null
}

function writeCookie(reply: FastifyReply, token: string, maxAgeSeconds: number) {
  reply.header('set-cookie', `${COOKIE}=${token}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; Secure; SameSite=Lax`)
}

const phone = z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use the international form, such as +27821234567')
const emailAddress = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter a valid email address'))
const password = z.string().min(8, 'Use at least 8 characters').max(200)
const code = z.string().regex(/^\d{6}$/, 'The code is 6 digits')
const name = z.string().trim().min(1).max(120)

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body)
  if (!result.success) throw new HttpError(400, 'invalid_input', result.error.issues[0]?.message ?? 'Invalid input')
  return result.data
}

/** Sign-in for the app's own users: a code sent by SMS, or email and password. */
export function createAuth<TSchema extends Record<string, unknown>>(options: AuthOptions<TSchema>): Auth {
  // Only the query builder is used, so the app's own schema type does not matter here.
  const db = options.db as unknown as NodePgDatabase
  const owners = new Set((options.owners ?? appSettings.owners).map((o) => o.trim().toLowerCase()))
  const users = new WeakMap<FastifyRequest, Promise<AuthUser | null>>()

  const publicUser = (row: typeof authUsers.$inferSelect): AuthUser => ({
    id: row.id,
    phone: row.phone,
    email: row.email,
    name: row.name,
    role: row.role,
  })

  async function issueCode(destination: string, purpose: 'sign_in' | 'reset'): Promise<string> {
    const [recent] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(authCodes)
      .where(and(eq(authCodes.destination, destination), gt(authCodes.createdAt, sql`now() - interval '1 hour'`)))
    if ((recent?.count ?? 0) >= MAX_CODES_PER_HOUR) {
      throw new HttpError(429, 'too_many_codes', 'Too many codes requested. Try again in an hour.')
    }
    const value = sixDigits()
    await db.insert(authCodes).values({
      destination,
      purpose,
      codeHash: codeHash(destination, value),
      expiresAt: sql`now() + interval '${sql.raw(String(CODE_MINUTES))} minutes'`,
    })
    return value
  }

  /** Check a code against the newest one sent. A right code is used up; a wrong one counts as an attempt. */
  async function redeemCode(destination: string, purpose: 'sign_in' | 'reset', value: string) {
    const [latest] = await db
      .select()
      .from(authCodes)
      .where(
        and(eq(authCodes.destination, destination), eq(authCodes.purpose, purpose), gt(authCodes.expiresAt, sql`now()`)),
      )
      .orderBy(desc(authCodes.createdAt))
      .limit(1)
    if (!latest) throw new HttpError(400, 'code_expired', 'That code has expired. Ask for a new one.')
    if (latest.attempts >= MAX_ATTEMPTS) {
      throw new HttpError(400, 'too_many_attempts', 'Too many wrong tries. Ask for a new code.')
    }
    if (latest.codeHash !== codeHash(destination, value)) {
      await db
        .update(authCodes)
        .set({ attempts: sql`${authCodes.attempts} + 1` })
        .where(eq(authCodes.id, latest.id))
      throw new HttpError(400, 'wrong_code', 'That code is not right. Check it and try again.')
    }
    await db.delete(authCodes).where(and(eq(authCodes.destination, destination), eq(authCodes.purpose, purpose)))
  }

  async function startSession(reply: FastifyReply, row: typeof authUsers.$inferSelect): Promise<AuthUser> {
    if (row.blocked) throw new HttpError(403, 'blocked', 'This account has been blocked.')
    const identity = row.phone ?? row.email ?? ''
    const role = owners.has(identity.toLowerCase()) ? 'owner' : row.role
    await db.update(authUsers).set({ role, lastSeenAt: sql`now()` }).where(eq(authUsers.id, row.id))

    const token = randomBytes(32).toString('base64url')
    await db.insert(authSessions).values({
      id: sha256(token),
      userId: row.id,
      expiresAt: sql`now() + interval '${sql.raw(String(SESSION_DAYS))} days'`,
    })
    writeCookie(reply, token, SESSION_DAYS * 24 * 60 * 60)
    return publicUser({ ...row, role })
  }

  async function loadUser(req: FastifyRequest): Promise<AuthUser | null> {
    const token = readCookie(req)
    if (!token) return null
    const [row] = await db
      .select({ user: authUsers })
      .from(authSessions)
      .innerJoin(authUsers, eq(authUsers.id, authSessions.userId))
      .where(and(eq(authSessions.id, sha256(token)), gt(authSessions.expiresAt, sql`now()`)))
      .limit(1)
    if (!row || row.user.blocked) return null
    return publicUser(row.user)
  }

  const getUser: Auth['getUser'] = (req) => {
    let user = users.get(req)
    if (!user) {
      user = loadUser(req)
      users.set(req, user)
    }
    return user
  }

  const requireUser: Auth['requireUser'] = async (req) => {
    const user = await getUser(req)
    if (!user) throw new HttpError(401, 'not_signed_in', 'Sign in to continue.')
    return user
  }

  const requireRole: Auth['requireRole'] = async (req, ...roles) => {
    const user = await requireUser(req)
    if (!roles.includes(user.role)) throw new HttpError(403, 'not_allowed', 'You do not have access to this.')
    return user
  }

  const routes: Auth['routes'] = async (app) => {
    app.post('/api/auth/sms/start', async (req, reply) => {
      const body = parse(z.object({ phone }), req.body)
      const value = await issueCode(body.phone, 'sign_in')
      await sms.send({ to: body.phone, text: `Your sign-in code is ${value}. It expires in ${CODE_MINUTES} minutes.` })
      return reply.code(204).send()
    })

    app.post('/api/auth/sms/verify', async (req, reply) => {
      const body = parse(z.object({ phone, code, name: name.optional() }), req.body)
      await redeemCode(body.phone, 'sign_in', body.code)
      const [existing] = await db.select().from(authUsers).where(eq(authUsers.phone, body.phone)).limit(1)
      const [row] = existing
        ? [existing]
        : await db.insert(authUsers).values({ phone: body.phone, name: body.name }).returning()
      return { user: await startSession(reply, row!) }
    })

    app.post('/api/auth/email/sign-up', async (req, reply) => {
      const body = parse(z.object({ email: emailAddress, password, name }), req.body)
      const [row] = await db
        .insert(authUsers)
        .values({ email: body.email, name: body.name, passwordHash: await hashPassword(body.password) })
        .onConflictDoNothing({ target: authUsers.email })
        .returning()
      if (!row) throw new HttpError(409, 'email_taken', 'There is already an account with that email. Sign in instead.')
      return { user: await startSession(reply, row) }
    })

    app.post('/api/auth/email/sign-in', async (req, reply) => {
      const body = parse(z.object({ email: emailAddress, password: z.string().max(200) }), req.body)
      const [row] = await db.select().from(authUsers).where(eq(authUsers.email, body.email)).limit(1)
      const ok = row?.passwordHash ? await passwordMatches(body.password, row.passwordHash) : false
      if (!row || !ok) throw new HttpError(401, 'wrong_email_or_password', 'That email or password is not right.')
      return { user: await startSession(reply, row) }
    })

    // Always answers the same way, so nobody can use it to find out who has an account.
    app.post('/api/auth/email/forgot', async (req, reply) => {
      const body = parse(z.object({ email: emailAddress }), req.body)
      const [row] = await db.select().from(authUsers).where(eq(authUsers.email, body.email)).limit(1)
      if (row) {
        const value = await issueCode(body.email, 'reset')
        await email.send({
          to: body.email,
          subject: 'Your password reset code',
          text: `Your password reset code is ${value}. It expires in ${CODE_MINUTES} minutes. If you did not ask for it, ignore this email.`,
        })
      }
      return reply.code(204).send()
    })

    app.post('/api/auth/email/reset', async (req, reply) => {
      const body = parse(z.object({ email: emailAddress, code, password }), req.body)
      await redeemCode(body.email, 'reset', body.code)
      const [row] = await db
        .update(authUsers)
        .set({ passwordHash: await hashPassword(body.password) })
        .where(eq(authUsers.email, body.email))
        .returning()
      if (!row) throw new HttpError(400, 'code_expired', 'That code has expired. Ask for a new one.')
      // A new password signs every other device out.
      await db.delete(authSessions).where(eq(authSessions.userId, row.id))
      return { user: await startSession(reply, row) }
    })

    app.get('/api/auth/me', async (req) => ({ user: await getUser(req) }))

    app.post('/api/auth/sign-out', async (req, reply) => {
      const token = readCookie(req)
      if (token) await db.delete(authSessions).where(eq(authSessions.id, sha256(token)))
      writeCookie(reply, '', 0)
      return reply.code(204).send()
    })
  }

  return { routes, getUser, requireUser, requireRole }
}
