import { timingSafeEqual } from 'node:crypto'
import { schema, type Db } from '@bms/db'
import { hashToken, newLoginCode, randomToken } from '@bms/shared'
import { TERMS_VERSION } from '@bms/shared/studio'
import { and, desc, eq, gt, isNull, sql } from 'drizzle-orm'
import type { FastifyInstance } from 'fastify'
import parsePhoneNumber from 'libphonenumber-js/min'
import { z } from 'zod'
import { balance } from './credits'
import { clientIp, member, refuse, setSession, signedIn, type Context, type Viewer } from './http'

/**
 * Getting in. People sign in with their email and a six-digit code sent to it; there are no
 * passwords. The first time, they also need an invite code. An invite either lets them start
 * a workspace of their own or adds them to someone else's.
 */

const CODE_MINUTES = 10
const MAX_ATTEMPTS = 5
const MAX_CODES_PER_15_MIN = 5
const STARTER_PLAN = 'starter'

const email = z.string().trim().toLowerCase().pipe(z.email())

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** An invite that can still be used by this email address, or a refusal that says why not. */
async function usableInvite(db: Db | Tx, code: string, forEmail: string) {
  const [invite] = await db.select().from(schema.invites).where(eq(schema.invites.code, code.trim().toUpperCase())).limit(1)
  const bad = (why: string) => refuse(403, 'bad_invite', why)
  if (!invite) throw bad('We don’t know that invite code. Check it and try again.')
  if (invite.revokedAt) throw bad('That invite has been cancelled.')
  if (invite.usedAt) throw bad('That invite has already been used.')
  if (invite.expiresAt < new Date()) throw bad('That invite has expired. Ask for a new one.')
  if (invite.email && invite.email !== forEmail) throw bad('That invite is for a different email address.')
  return invite
}

/** E.164, or a refusal. */
export function phoneNumber(input: string): string {
  const parsed = parsePhoneNumber(input)
  if (!parsed?.isValid()) throw refuse(400, 'invalid', 'That phone number does not look right. Include the country code.')
  return parsed.number
}

/** What the studio needs to know about the person on every page. */
export async function describeViewer(db: Db, viewer: Viewer) {
  const { user, workspace, role } = viewer
  const [workspaces, [terms]] = await Promise.all([
    db
      .select({ id: schema.workspaces.id, name: schema.workspaces.name, role: schema.memberships.role })
      .from(schema.memberships)
      .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.memberships.workspaceId))
      .where(eq(schema.memberships.userId, user.id))
      .orderBy(schema.memberships.createdAt),
    db
      .select({ version: schema.termsAcceptances.version })
      .from(schema.termsAcceptances)
      .where(and(eq(schema.termsAcceptances.userId, user.id), eq(schema.termsAcceptances.version, TERMS_VERSION)))
      .limit(1),
  ])
  return {
    user: { id: user.id, email: user.email, name: user.name, phone: user.phone },
    workspace: workspace && {
      id: workspace.id,
      name: workspace.name,
      businessType: workspace.businessType,
      town: workspace.town,
      phone: workspace.phone,
    },
    role,
    workspaces,
    credits: workspace ? await balance(db, workspace.id) : null,
    // First setup: an owner describes the business once, and everyone accepts the current terms.
    needs: { business: role === 'owner' && !workspace?.town, terms: !terms },
  }
}

export function authRoutes(app: FastifyInstance, { db, mail }: Context) {
  // Step one: ask for a code. A new person must hold an invite.
  app.post('/api/auth/start', async (req) => {
    const body = z.object({ email, inviteCode: z.string().trim().max(40).optional() }).parse(req.body)
    const inviteCode = body.inviteCode || undefined

    const [user] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, body.email)).limit(1)
    const invite = inviteCode ? await usableInvite(db, inviteCode, body.email) : null
    if (!user && !invite) {
      throw refuse(403, 'invite_needed', 'BMS Lab is invite only. Enter your invite code to sign in for the first time.')
    }

    const [recent] = await db
      .select({ count: sql<string>`count(*)` })
      .from(schema.loginCodes)
      .where(and(eq(schema.loginCodes.email, body.email), gt(schema.loginCodes.createdAt, new Date(Date.now() - 15 * 60_000))))
    if (Number(recent?.count ?? 0) >= MAX_CODES_PER_15_MIN) {
      throw refuse(429, 'too_many', 'We have sent several codes already. Wait a few minutes, then try again.')
    }

    const code = newLoginCode()
    const [row] = await db
      .insert(schema.loginCodes)
      .values({
        email: body.email,
        codeHash: '',
        inviteCode: invite?.code,
        expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000),
      })
      .returning({ id: schema.loginCodes.id })
    // Hashed with the row's id, so the same six digits never hash the same way twice.
    await db.update(schema.loginCodes).set({ codeHash: hashToken(`${row!.id}:${code}`) }).where(eq(schema.loginCodes.id, row!.id))

    await mail.send({
      to: body.email,
      subject: `${code} is your BMS Lab sign-in code`,
      text: `Your BMS Lab sign-in code is ${code}.\n\nIt works for ${CODE_MINUTES} minutes. If you did not ask for it, you can ignore this email.`,
    })
    return { ok: true }
  })

  // Step two: the code. This is where a new account, its workspace or its team place are made.
  app.post('/api/auth/verify', async (req, reply) => {
    const body = z.object({ email, code: z.string().trim().regex(/^\d{6}$/, 'Enter the six digits from the email') }).parse(req.body)

    const [pending] = await db
      .select()
      .from(schema.loginCodes)
      .where(and(eq(schema.loginCodes.email, body.email), isNull(schema.loginCodes.usedAt), gt(schema.loginCodes.expiresAt, new Date())))
      .orderBy(desc(schema.loginCodes.createdAt))
      .limit(1)
    if (!pending || pending.attempts >= MAX_ATTEMPTS) {
      throw refuse(400, 'code_expired', 'That code no longer works. Ask for a new one.')
    }
    const given = Buffer.from(hashToken(`${pending.id}:${body.code}`))
    if (!timingSafeEqual(given, Buffer.from(pending.codeHash))) {
      await db
        .update(schema.loginCodes)
        .set({ attempts: sql`${schema.loginCodes.attempts} + 1` })
        .where(eq(schema.loginCodes.id, pending.id))
      throw refuse(400, 'bad_code', 'That code is not right. Check the email and try again.')
    }

    const token = randomToken()
    await db.transaction(async (tx) => {
      await tx.update(schema.loginCodes).set({ usedAt: new Date() }).where(eq(schema.loginCodes.id, pending.id))
      await tx.insert(schema.users).values({ email: body.email }).onConflictDoNothing()
      const [user] = await tx.select().from(schema.users).where(eq(schema.users.email, body.email)).limit(1)

      let workspaceId: string | null = null
      if (pending.inviteCode) {
        const invite = await usableInvite(tx, pending.inviteCode, body.email)
        if (invite.workspaceId && invite.role) {
          workspaceId = invite.workspaceId
          await tx.insert(schema.memberships).values({ workspaceId, userId: user!.id, role: invite.role }).onConflictDoNothing()
        } else {
          const [workspace] = await tx
            .insert(schema.workspaces)
            .values({ name: invite.business ?? 'My business', plan: STARTER_PLAN })
            .returning({ id: schema.workspaces.id })
          workspaceId = workspace!.id
          await tx.insert(schema.memberships).values({ workspaceId, userId: user!.id, role: 'owner' })
          if (invite.credits > 0) {
            await tx.insert(schema.creditLedger).values({
              workspaceId,
              kind: 'adjustment',
              amount: invite.credits,
              reason: `Starting credits from invite ${invite.code}`,
            })
          }
        }
        await tx.update(schema.invites).set({ usedAt: new Date(), usedBy: user!.id }).where(eq(schema.invites.code, invite.code))
      }

      await tx.insert(schema.sessions).values({
        id: hashToken(token),
        userId: user!.id,
        workspaceId,
        userAgent: (req.headers['user-agent'] ?? '').slice(0, 400),
        ip: clientIp(req),
      })
    })

    setSession(reply, token)
    return { ok: true }
  })

  app.post('/api/auth/waitlist', async (req) => {
    const body = z.object({ email }).parse(req.body)
    await db.insert(schema.waitlist).values({ email: body.email }).onConflictDoNothing()
    return { ok: true }
  })

  app.post('/api/auth/signout', async (req, reply) => {
    if (req.viewer) {
      await db.update(schema.sessions).set({ revokedAt: new Date() }).where(eq(schema.sessions.id, req.viewer.sessionId))
    }
    setSession(reply, null)
    return { ok: true }
  })

  app.get('/api/me', async (req) => describeViewer(db, signedIn(req)))

  // First setup: the owner's business details, and everyone's agreement to the terms.
  app.post('/api/onboarding', async (req) => {
    const viewer = signedIn(req)
    const state = await describeViewer(db, viewer)
    const body = z
      .object({
        businessName: z.string().trim().min(1).max(120).optional(),
        businessType: z.string().trim().min(1).max(60).optional(),
        town: z.string().trim().min(1).max(80).optional(),
        phone: z.string().trim().max(30).optional(),
        acceptTerms: z.literal(true, 'Tick the box to agree to the terms'),
      })
      .parse(req.body)

    if (state.needs.business) {
      const { workspace } = member(req, 'owner')
      if (!body.businessName || !body.businessType || !body.town || !body.phone) {
        throw refuse(400, 'invalid', 'Fill in your business name, what you do, your town and a phone number.')
      }
      await db
        .update(schema.workspaces)
        .set({ name: body.businessName, businessType: body.businessType, town: body.town, phone: phoneNumber(body.phone) })
        .where(eq(schema.workspaces.id, workspace.id))
    }
    await db
      .insert(schema.termsAcceptances)
      .values({ userId: viewer.user.id, version: TERMS_VERSION, ip: clientIp(req) })
      .onConflictDoNothing()
    return { ok: true }
  })
}
